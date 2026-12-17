const test = require('node:test');
const assert = require('node:assert/strict');
const { app, start } = require('../server');
const allowedOrigin = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())[0];

test('health endpoint responds and CORS reflects the configured development origin', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
   const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`, {
    headers: { Origin: allowedOrigin },
  });
  assert.equal(response.status, 200);
  const health = await response.json();
  assert.equal(health.status, 'ok');
  assert.equal(typeof health.integrations.mongodb, 'string');
  assert.deepEqual(Object.keys(health.integrations).sort(), ['email', 'mongodb']);
  assert.equal(response.headers.get('access-control-allow-origin'), allowedOrigin);
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
});

test('startup stays online with missing integrations and health reports their status', async (t) => {
  const old = Object.fromEntries(['JWT_SECRET', 'MONGO_URI', 'RESEND_API_KEY', 'EMAIL_FROM'].map((key) => [key, process.env[key]]));
  process.env.JWT_SECRET = 'a'.repeat(64);
  for (const key of ['MONGO_URI', 'RESEND_API_KEY', 'EMAIL_FROM']) process.env[key] = '';
  const server = start({ port: 0 });
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => {
    for (const [key, value] of Object.entries(old)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
    return new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.integrations.mongodb, 'missing');
  assert.equal(body.integrations.email, 'missing');
  assert.deepEqual(Object.keys(body.integrations).sort(), ['email', 'mongodb']);
  const removedRoute = await fetch(`http://127.0.0.1:${server.address().port}/api/orders/webhook`, { method: 'POST' });
  assert.equal(removedRoute.status, 404);
});
