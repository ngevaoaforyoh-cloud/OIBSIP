const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const databaseReady = require('../middleware/databaseReady');

function makeResponse() {
  return {
    statusCode: 200,
    body: null,

    status(code) {
      this.statusCode = code;
      return this;
    },

    json(body) {
      this.body = body;
      return this;
    }
  };
}

test('support routes return 503 when MongoDB is disconnected', (t) => {
  const originalState = mongoose.connection.readyState;

  t.after(() => {
    mongoose.connection.readyState = originalState;
  });

  mongoose.connection.readyState = 0;

  const routes = [
    ['POST', '/support/guest'],
    ['GET', '/support/guest/507f1f77bcf86cd799439011/messages'],
    ['POST', '/support/guest/507f1f77bcf86cd799439011/messages'],
    ['POST', '/support/conversations'],
    ['GET', '/support/conversations'],
    ['GET', '/support/conversations/507f1f77bcf86cd799439011/messages'],
    ['POST', '/support/conversations/507f1f77bcf86cd799439011/messages'],
    ['GET', '/support/admin/conversations'],
    ['GET', '/support/admin/conversations/507f1f77bcf86cd799439011/messages'],
    ['POST', '/support/admin/conversations/507f1f77bcf86cd799439011/messages'],
    ['PATCH', '/support/admin/conversations/507f1f77bcf86cd799439011/status']
  ];

  for (const [method, path] of routes) {
    const req = { method, path };
    const res = makeResponse();
    let nextCalled = false;

    databaseReady(req, res, () => {
      nextCalled = true;
    });

    assert.equal(res.statusCode, 503, `${method} ${path} should return 503`);
    assert.equal(nextCalled, false, `${method} ${path} should not continue`);
    assert.match(res.body.message, /database is temporarily unavailable/i);
  }
});

test('support routes continue when MongoDB is connected', (t) => {
  const originalState = mongoose.connection.readyState;

  t.after(() => {
    mongoose.connection.readyState = originalState;
  });

  mongoose.connection.readyState = 1;

  const routes = [
    ['POST', '/support/guest'],
    ['GET', '/support/conversations'],
    ['GET', '/support/admin/conversations']
  ];

  for (const [method, path] of routes) {
    const req = { method, path };
    const res = makeResponse();
    let nextCalled = false;

    databaseReady(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true, `${method} ${path} should continue`);
    assert.equal(res.statusCode, 200);
  }
});

test('unrelated routes are not blocked by database readiness middleware', (t) => {
  const originalState = mongoose.connection.readyState;

  t.after(() => {
    mongoose.connection.readyState = originalState;
  });

  mongoose.connection.readyState = 0;

  const req = {
    method: 'GET',
    path: '/health'
  };

  const res = makeResponse();
  let nextCalled = false;

  databaseReady(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(res.statusCode, 200);
});