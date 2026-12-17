const test = require('node:test');
const assert = require('node:assert/strict');
const { isEmail, validateBody } = require('../middleware/requestSecurity');
const { adminOnly } = require('../middleware/authMiddleware');
const { nextOrderState } = require('../utils/orderState');
const { createStockDeductor } = require('../utils/inventoryService');
const { inspectIntegrations } = require('../utils/startupPreflight');
const { validateSelectedIngredients, validateCheckout } = require('../utils/orderValidation');
const { sessionCookieOptions } = require('../utils/sessionCookie');
const { registerUser, loginUser, resetPassword } = require('../controllers/authController');
const { rateLimit } = require('../middleware/requestSecurity');

const response = () => ({ statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });

test('email and body validation reject malformed or unexpected input', () => {
  assert.equal(isEmail('customer@example.test'), true);
  assert.equal(isEmail('bad email'), false);
  const res = response(); let proceeded = false;
  validateBody(['email'])({ body: { email: 'x', role: 'admin' } }, res, () => { proceeded = true; });
  assert.equal(res.statusCode, 400);
  assert.equal(proceeded, false);
});

test('order input rejects client-supplied prices, bad ids, and quantity tampering', () => {
  const id = '0123456789abcdef01234567';
  const secondId = '1123456789abcdef01234567';
  assert.deepEqual(validateSelectedIngredients([{ id, quantity: 1 }, { id: secondId, quantity: 1 }]), [id, secondId]);
  assert.throws(() => validateSelectedIngredients([{ id, quantity: 1, price: 0.01 }, { id: secondId, quantity: 1 }]), { status: 400 });
  assert.throws(() => validateSelectedIngredients([{ id: 'bad-id', quantity: 1 }, { id: secondId, quantity: 1 }]), { status: 400 });
  assert.throws(() => validateSelectedIngredients([{ id, quantity: 2 }, { id: secondId, quantity: 1 }]), { status: 400 });
});

test('public registration rejects invalid payload before database access', async () => {
  const res = response();
  await registerUser({ body: { name: {}, email: 'nope', password: 'short', role: 'admin' } }, res, (error) => { throw error; });
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /valid email/);
});

test('login and password reset reject invalid payload before database access', async () => {
  const loginResponse = response();
  await loginUser({ body: { email: {}, password: 'pw' } }, loginResponse, (error) => { throw error; });
  assert.equal(loginResponse.statusCode, 400);
  const resetResponse = response();
  await resetPassword({ body: { password: 'short' }, params: { token: 'anything' } }, resetResponse, (error) => { throw error; });
  assert.equal(resetResponse.statusCode, 400);
});

test('rate limiter blocks repeated requests in the same window', () => {
  const limit = rateLimit({ max: 1, windowMs: 60000 });
  const makeRes = () => ({ statusCode: 200, headers: {}, set(key, value) { this.headers[key] = value; }, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
  const req = { baseUrl: '/test', path: '/rate-limit', ip: 'test-client' };
  let passed = false; limit(req, makeRes(), () => { passed = true; }); assert.equal(passed, true);
  const blocked = makeRes(); limit(req, blocked, () => { throw new Error('second request should be blocked'); });
  assert.equal(blocked.statusCode, 429);
});

test('admin authorization rejects customers and allows administrators', () => {
  const denied = response(); let advanced = false;
  adminOnly({ user: { role: 'user' } }, denied, () => { advanced = true; });
  assert.equal(denied.statusCode, 403); assert.equal(advanced, false);
  adminOnly({ user: { role: 'admin' } }, response(), () => { advanced = true; });
  assert.equal(advanced, true);
});

test('order status only advances one step and delivered is terminal', () => {
  assert.equal(nextOrderState('received', 'in_kitchen'), 'in_kitchen');
  assert.equal(nextOrderState('received', 'delivered'), null);
  assert.equal(nextOrderState('delivered', 'in_kitchen'), null);
});

test('checkout requires a supported method and a valid idempotency key', () => {
  const items = ['0123456789abcdef01234567', '1123456789abcdef01234567', '2123456789abcdef01234567'].map(id => ({ id, quantity: 1 }));
  assert.deepEqual(validateCheckout({ items, paymentMethod: 'cash_on_delivery', idempotencyKey: 'request-key-0123456789' }), items.map(item => item.id));
  assert.deepEqual(validateCheckout({ items, paymentMethod: 'simulated_online', idempotencyKey: 'request-key-0123456789' }), items.map(item => item.id));
  assert.throws(() => validateCheckout({ items, paymentMethod: 'unsupported_gateway', idempotencyKey: 'request-key-0123456789' }), { status: 400 });
  assert.throws(() => validateCheckout({ items, paymentMethod: 'simulated_online', idempotencyKey: 'short' }), { status: 400 });
});

test('startup preflight classifies configuration without echoing secrets', () => {
  const fixture = {
  MONGO_URI: 'broken-uri',
  RESEND_API_KEY: 'test-api-key',
  EMAIL_FROM: 'invalid-sender',
};
  const status = inspectIntegrations(fixture);
  assert.deepEqual(status, { mongodb: 'misconfigured', email: 'misconfigured' });
  assert.equal(JSON.stringify(status).includes('private-'), false);
});

test('session cookie is HttpOnly, strict same-site, and Secure in production', () => {
  const local = sessionCookieOptions({ NODE_ENV: 'development' });
  const production = sessionCookieOptions({ NODE_ENV: 'production' });
  assert.equal(local.httpOnly, true);
  assert.equal(local.sameSite, 'strict');
  assert.equal(local.secure, false);
  assert.equal(production.secure, true);
  assert.equal(local.path, '/');
  assert.equal(local.maxAge, 7 * 24 * 60 * 60 * 1000);
});

test('atomic stock deduction allows no more than available stock under contention', async () => {
  let stock = 1; const filters = [];
  const deduct = createStockDeductor({ updateOne: async (filter, update) => {
    filters.push(filter);
    if (stock < filter.stock.$gte) return { modifiedCount: 0 };
    stock += update.$inc.stock;
    return { modifiedCount: 1 };
  } });
  const outcomes = await Promise.all(Array.from({ length: 20 }, () => deduct('test-ingredient', 1)));
  assert.equal(outcomes.filter(Boolean).length, 1);
  assert.equal(stock, 0);
  assert.ok(filters.every(filter => filter.stock.$gte === 1));
});
