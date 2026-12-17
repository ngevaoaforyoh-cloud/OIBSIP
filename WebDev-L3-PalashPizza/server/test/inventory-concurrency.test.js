const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const configureMongoDns = require('../config/db').configureMongoDns;

const Inventory = require('../models/Inventory');
const Order = require('../models/Order');
const { createOrder } = require('../controllers/checkoutController');


const callCheckout = (userId, items, paymentMethod, idempotencyKey) => new Promise((resolve, reject) => {
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      resolve({ status: this.statusCode, body });
      return this;
    },
  };

  const next = (error) => {
    if (error?.status) {
      resolve({
        status: error.status,
        body: { message: error.message },
      });
      return;
    }

    reject(error);
  };

  createOrder(
    {
      user: { _id: userId },
      body: { items, paymentMethod, idempotencyKey },
    },
    res,
    next
  );
});

test('MongoDB transactions create COD/demo orders idempotently and prevent stock oversell', { skip: !process.env.TEST_MONGO_URI && 'Set TEST_MONGO_URI to a MongoDB test replica set to run this integration check' }, async () => {
  configureMongoDns();

await mongoose.connect(process.env.TEST_MONGO_URI, {
  serverSelectionTimeoutMS: 15000
});
  const suffix = new mongoose.Types.ObjectId().toString();
  const userId = new mongoose.Types.ObjectId();
  const names = ['base', 'sauce', 'cheese'].map(category => `checkout-${category}-${suffix}`);
  const rows = await Inventory.create([
    { name: names[0], category: 'base', stock: 2, threshold: 0, price: 12.5 },
    { name: names[1], category: 'sauce', stock: 2, threshold: 0, price: 4 },
    { name: names[2], category: 'cheese', stock: 2, threshold: 0, price: 8.5 },
  ]);
  const items = rows.map(item => ({ id: item._id.toString(), quantity: 1 }));
  const keys = [`cod-checkout-${suffix}`, `demo-checkout-${suffix}`, `race-checkout-${suffix}`];
  try {
    const codAttempts = await Promise.all([
      callCheckout(userId, items, 'cash_on_delivery', keys[0]),
      callCheckout(userId, items, 'cash_on_delivery', keys[0]),
    ]);
    assert.deepEqual(codAttempts.map(result => result.status).sort(), [200, 201]);
    assert.equal(
  String(codAttempts[0].body.order._id),
  String(codAttempts[1].body.order._id)
);
    assert.equal(codAttempts[0].body.order.paymentStatus, 'cod_due');
console.log('DEBUG after COD:', await Inventory.find({ _id: { $in: rows.map(row => row._id) } }).select('name stock').lean());
    const demo = await callCheckout(userId, items, 'simulated_online', keys[1]);
    assert.equal(demo.status, 201);
    assert.equal(demo.body.order.paymentStatus, 'demo_paid');
    assert.equal(demo.body.demonstration, true);
    assert.match(demo.body.message, /No real payment was processed/);

    const oversell = await callCheckout(userId, items, 'cash_on_delivery', keys[2]);
    assert.equal(oversell.status, 409);
    assert.equal((await Inventory.findById(rows[0]._id)).stock, 0);
    assert.equal(await Order.countDocuments({ user: userId }), 2);
  } finally {
    await Order.deleteMany({ user: userId });
    await Inventory.deleteMany({ _id: { $in: rows.map(row => row._id) } });
    await mongoose.disconnect();
  }
});
