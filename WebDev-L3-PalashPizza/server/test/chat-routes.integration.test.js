const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const Conversation = require('../models/Conversation');
const { app } = require('../server');
const { SESSION_COOKIE_NAME } = require('../utils/sessionCookie');

const TEST_SECRET = 'support-route-test-secret-with-more-than-32-characters';

test('support admin routes enforce real HTTP authentication and authorization', async (t) => {
  const originalSecret = process.env.JWT_SECRET;
  const originalState = mongoose.connection.readyState;
  const originalFindById = User.findById;
  const originalConversationFind = Conversation.find;
  const originalCountDocuments = Conversation.countDocuments;

  process.env.JWT_SECRET = TEST_SECRET;
  mongoose.connection.readyState = 1;

  const customer = {
    _id: '507f1f77bcf86cd799439011',
    role: 'user',
    sessionVersion: 0
  };

  const admin = {
    _id: '507f1f77bcf86cd799439012',
    role: 'admin',
    sessionVersion: 0
  };

  const users = new Map([
    [customer._id, customer],
    [admin._id, admin]
  ]);

  User.findById = (id) => ({
    select: async () => users.get(String(id)) || null
  });

  Conversation.find = () => ({
    select() { return this; },
    populate() { return this; },
    sort() { return this; },
    skip() { return this; },
    limit() { return this; },
    lean: async () => []
  });

  Conversation.countDocuments = async () => 0;

  const server = app.listen(0);

  t.after(async () => {
    server.close();

    User.findById = originalFindById;
    Conversation.find = originalConversationFind;
    Conversation.countDocuments = originalCountDocuments;

    mongoose.connection.readyState = originalState;

    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalSecret;
    }
  });

  await new Promise((resolve) => server.once('listening', resolve));

  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/api/support/admin/conversations`;

  // Case 1: Unauthenticated visitor.
  const unauthenticatedResponse = await fetch(url);

  assert.equal(unauthenticatedResponse.status, 401);

  // Case 2: Authenticated ordinary customer.
  const customerToken = jwt.sign(
    { id: customer._id, sv: customer.sessionVersion },
    TEST_SECRET
  );

  const customerResponse = await fetch(url, {
    headers: {
      Cookie: `${SESSION_COOKIE_NAME}=${customerToken}`
    }
  });

  assert.equal(customerResponse.status, 403);

  // Case 3: Authenticated administrator.
  const adminToken = jwt.sign(
    { id: admin._id, sv: admin.sessionVersion },
    TEST_SECRET
  );

  const adminResponse = await fetch(url, {
    headers: {
      Cookie: `${SESSION_COOKIE_NAME}=${adminToken}`
    }
  });

  assert.equal(adminResponse.status, 200);

  const adminBody = await adminResponse.json();

  assert.deepEqual(adminBody.conversations, []);
});