const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { registerUser, verifyEmail, loginUser, getCurrentUser, logoutUser } = require('../controllers/authController');
const { protect, adminOnly } = require('../middleware/authMiddleware');
const parseCookies = require('../utils/parseCookies');
const { sessionCookieOptions, SESSION_COOKIE_NAME, LEGACY_SESSION_COOKIE_NAME } = require('../utils/sessionCookie');

const testSecret = 'auth-cookie-regression-test-secret-64-characters-long-00000000';

function makeResponse() {
  return {
    statusCode: 200,
    cookieCalls: [],
    clearCookieCalls: [],
    status(code) { this.statusCode = code; return this; },
    cookie(name, value, options) { this.cookieCalls.push({ name, value, options }); return this; },
    clearCookie(name, options) { this.clearCookieCalls.push({ name, options }); return this; },
    json(body) { this.body = body; return this; },
  };
}

function mockVerificationUpdate(result) {
  const original = User.findOneAndUpdate;
  let query;

  User.findOneAndUpdate = async (filter, update, options) => {
    query = { filter, update, options };
    return result;
  };

  return {
    get query() { return query; },
    restore() { User.findOneAndUpdate = original; }
  };
}

test('email verification accepts a valid token and marks the account verified', async () => {
  const crypto = require('node:crypto');
  const mock = mockVerificationUpdate({ _id: '507f1f77bcf86cd799439018' });

  const token = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const res = makeResponse();

  try {
    await verifyEmail({ body: { token } }, res, (error) => { throw error; });

    assert.equal(res.statusCode, 200);
    assert.match(res.body.message, /verified successfully/i);
    assert.equal(mock.query.filter.verificationToken, hash);
    assert.equal(mock.query.filter.isVerified, false);
    assert.ok(mock.query.filter.verificationTokenExpires.$gt);
    assert.equal(mock.query.update.$set.isVerified, true);
    assert.equal(mock.query.options.new, true);
  } finally {
    mock.restore();
  }
});
test('email verification rejects invalid token formats before database access', async () => {
  const original = User.findOneAndUpdate;
  let databaseCalled = false;
  User.findOneAndUpdate = async () => {
    databaseCalled = true;
    return null;
  };

  const res = makeResponse();

  try {
    await verifyEmail({ body: { token: 'invalid-token' } }, res, (error) => { throw error; });

    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /invalid verification token/i);
    assert.equal(databaseCalled, false);
  } finally {
    User.findOneAndUpdate = original;
  }
});

test('email verification rejects expired, unknown, or already-used tokens', async () => {
  const mock = mockVerificationUpdate(null);
  const token = require('node:crypto').randomBytes(32).toString('hex');
  const res = makeResponse();

  try {
    await verifyEmail({ body: { token } }, res, (error) => { throw error; });

    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /invalid, expired, or already used/i);
    assert.equal(mock.query.filter.isVerified, false);
  } finally {
    mock.restore();
  }
});
function mockFindById(user) {
  const original = User.findById;
  User.findById = () => ({ select: async () => user });
  return () => { User.findById = original; };
}

test('registration creates a normal customer account and never accepts an admin role', async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const previousEnv = Object.fromEntries(['EMAIL_USER', 'EMAIL_PASS', 'NODE_ENV'].map((key) => [key, process.env[key]]));
  let created;
  User.findOne = async () => null;
  User.create = async (document) => { created = document; return { _id: '507f1f77bcf86cd799439016', ...document }; };
  process.env.EMAIL_USER = '';
  process.env.EMAIL_PASS = '';
  process.env.NODE_ENV = 'test';
  const res = makeResponse();

  try {
    await registerUser({ body: { name: 'Test Customer', email: 'customer@example.test', password: 'correct horse battery' , role: 'admin' } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 201);
    assert.equal(created.role, 'user');
    assert.equal(res.body.userId, '507f1f77bcf86cd799439016');
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    for (const [key, value] of Object.entries(previousEnv)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

function withSecret() {
  const previous = process.env.JWT_SECRET;
  process.env.JWT_SECRET = testSecret;

  return () => {
    if (previous === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previous;
  };
}
test('registration remains successful when verification email delivery fails', async () => {
  const originalFindOne = User.findOne;
  const originalCreate = User.create;
  const originalTransport = nodemailer.createTransport;
  const previousEnv = Object.fromEntries(['EMAIL_USER', 'EMAIL_PASS', 'NODE_ENV', 'CLIENT_URL'].map((key) => [key, process.env[key]]));
  let created;
  User.findOne = async () => null;
  User.create = async (document) => { created = document; return { _id: '507f1f77bcf86cd799439017', ...document }; };
  nodemailer.createTransport = () => ({ sendMail: async () => { throw Object.assign(new Error('SMTP unavailable'), { code: 'ECONNECTION' }); } });
  process.env.EMAIL_USER = 'test@example.test';
  process.env.EMAIL_PASS = 'test-only-password';
  process.env.NODE_ENV = 'test';
  process.env.CLIENT_URL = 'http://localhost:5173';
  const res = makeResponse();

  try {
    await registerUser({ body: { name: 'Mail Failure Customer', email: 'mail-failure@example.test', password: 'correct horse battery' } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 201);
    assert.ok(created);
    assert.match(res.body.message, /account was created/i);
    assert.match(res.body.message, /verification email could not be sent/i);
  } finally {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    nodemailer.createTransport = originalTransport;
    for (const [key, value] of Object.entries(previousEnv)) if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test('login issues the expected HttpOnly session cookie with a valid JWT', async () => {
  const restoreSecret = withSecret();
  const originalFindOne = User.findOne;
  const password = 'correct test password';
  const user = {
    _id: '507f1f77bcf86cd799439011',
    name: 'Pizza Customer',
    email: 'customer@example.test',
    role: 'user',
    sessionVersion: 4,
    isVerified: true,
    password: await bcrypt.hash(password, 4),
    phone: '',
    savedAddresses: [],
  };
  User.findOne = () => ({ select: async () => user });
  const res = makeResponse();

  try {
    await loginUser({ body: { email: user.email, password } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 200);
    assert.equal(res.cookieCalls.length, 1);
    const issued = res.cookieCalls[0];
    assert.equal(issued.name, 'palash_chat_access');
    assert.equal(issued.name, SESSION_COOKIE_NAME);
    assert.equal(issued.options.httpOnly, true);
    assert.equal(issued.options.sameSite, 'strict');
    assert.equal(issued.options.secure, false);
    assert.equal(issued.options.path, '/');
    assert.equal(issued.options.maxAge, 7 * 24 * 60 * 60 * 1000);
    assert.deepEqual(res.clearCookieCalls.map((item) => item.name), [LEGACY_SESSION_COOKIE_NAME]);
    const decoded = jwt.verify(issued.value, testSecret);
    assert.equal(decoded.id, user._id);
    assert.equal(decoded.sv, user.sessionVersion);
  } finally {
    User.findOne = originalFindOne;
    restoreSecret();
  }
});

test('admin login retains the database role and passes authenticated admin authorization', async () => {
  const restoreSecret = withSecret();
  const originalFindOne = User.findOne;
  const admin = {
    _id: '507f1f77bcf86cd799439014',
    name: 'Pizza Admin',
    email: 'admin@example.test',
    role: 'admin',
    sessionVersion: 0,
    isVerified: true,
    password: await bcrypt.hash('correct admin password', 4),
    savedAddresses: [],
  };
  User.findOne = () => ({ select: async () => admin });
  const loginResponse = makeResponse();
  const authorizationResponse = makeResponse();
  let nextCalls = 0;

  try {
    await loginUser({ body: { email: admin.email, password: 'correct admin password' } }, loginResponse, (error) => { throw error; });
    assert.equal(loginResponse.body.user.role, 'admin');
    const restoreFind = mockFindById(admin);
    const req = { headers: {}, cookies: { [SESSION_COOKIE_NAME]: loginResponse.cookieCalls[0].value } };
    try {
      await protect(req, authorizationResponse, () => adminOnly(req, authorizationResponse, () => { nextCalls += 1; }));
    } finally {
      restoreFind();
    }
    assert.equal(nextCalls, 1);
  } finally {
    User.findOne = originalFindOne;
    restoreSecret();
  }
});

test('cookie parser decodes the access cookie before protected routes run', () => {
  const token = 'header.payload.signature';
  const cookies = parseCookies(`other=value; ${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`);
  assert.equal(cookies[SESSION_COOKIE_NAME], token);
  assert.equal(cookies.pizzaSession, undefined);
});

test('authenticated user retrieval accepts the access cookie and verifies session version', async () => {
  const restoreSecret = withSecret();
  const user = {
    _id: '507f1f77bcf86cd799439012',
    name: 'Pizza Customer',
    email: 'customer@example.test',
    role: 'user',
    sessionVersion: 2,
    phone: '',
    savedAddresses: [],
  };
  const restoreFind = mockFindById(user);
  const token = jwt.sign({ id: user._id, sv: user.sessionVersion }, testSecret, { expiresIn: '7d' });
  const req = { headers: {}, cookies: parseCookies(`${SESSION_COOKIE_NAME}=${token}`) };
  const res = makeResponse();
  let nextCalls = 0;

  try {
    await protect(req, res, () => { nextCalls += 1; });
    assert.equal(nextCalls, 1);
    getCurrentUser(req, res);
    assert.equal(res.body.user.id, user._id);
    assert.equal(res.body.user.role, 'user');
  } finally {
    restoreFind();
    restoreSecret();
  }
});

test('protected routes reject missing cookies and stale cookie names', async () => {
  const res = makeResponse();
  let nextCalls = 0;
  await protect({ headers: {}, cookies: { pizzaSession: 'old-session' } }, res, () => { nextCalls += 1; });
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, 'Not authorized, token missing');
  assert.equal(nextCalls, 0);
});

test('protected routes reject invalid JWTs', async () => {
  const res = makeResponse();
  let nextCalls = 0;
  await protect({ headers: {}, cookies: { [SESSION_COOKIE_NAME]: 'not-a-valid-jwt' } }, res, () => { nextCalls += 1; });
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.message, 'Invalid or expired token');
  assert.equal(nextCalls, 0);
});

test('protected routes reject expired JWTs', async () => {
  const restoreSecret = withSecret();
  const token = jwt.sign({ id: '507f1f77bcf86cd799439015', sv: 0 }, testSecret, { expiresIn: -1 });
  const res = makeResponse();
  let nextCalls = 0;
  try {
    await protect({ headers: {}, cookies: { [SESSION_COOKIE_NAME]: token } }, res, () => { nextCalls += 1; });
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, 'Invalid or expired token');
    assert.equal(nextCalls, 0);
  } finally {
    restoreSecret();
  }
});

test('admin authorization still denies a customer authenticated by the session cookie', async () => {
  const restoreSecret = withSecret();
  const user = {
    _id: '507f1f77bcf86cd799439013',
    role: 'user',
    sessionVersion: 0,
  };
  const restoreFind = mockFindById(user);
  const token = jwt.sign({ id: user._id, sv: user.sessionVersion }, testSecret);
  const req = { headers: {}, cookies: { [SESSION_COOKIE_NAME]: token } };
  const res = makeResponse();
  let nextCalls = 0;

  try {
    await protect(req, res, () => adminOnly(req, res, () => { nextCalls += 1; }));
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.message, 'Admin access required');
    assert.equal(nextCalls, 0);
  } finally {
    restoreFind();
    restoreSecret();
  }
});

test('logout clears both the current and legacy session cookie names', () => {
  const res = makeResponse();
  logoutUser({}, res);
  assert.deepEqual(res.clearCookieCalls.map((item) => item.name), [SESSION_COOKIE_NAME, LEGACY_SESSION_COOKIE_NAME]);
  assert.deepEqual(res.body, { message: 'Signed out' });
});
