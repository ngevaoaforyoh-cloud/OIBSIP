const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const configureMongoDns = require('../config/db').configureMongoDns;

const User = require('../models/User');
const Order = require('../models/Order');
const Inventory = require('../models/Inventory');

const {
  createCancelOrderHandler
} = require('../controllers/shopController');

const cancelOrder = createCancelOrderHandler();

const callCancel = async (orderId, userId, role = 'user', reason = '') => {
  return new Promise((resolve, reject) => {
    const req = {
      params: { id: String(orderId) },
      user: { _id: userId, role },
      body: { reason }
    };

    const res = {
      statusCode: 200,

      status(code) {
        this.statusCode = code;
        return this;
      },

      json(body) {
        resolve({
          status: this.statusCode,
          body
        });
      }
    };

    cancelOrder(req, res, (error) => {
      resolve({
        status: error.status || 500,
        body: { message: error.message }
      });
    });
  });
};

test('real MongoDB cancellation transactions restore inventory exactly once and roll back failures', {
  skip: !process.env.TEST_MONGO_URI
    ? 'Set TEST_MONGO_URI to the isolated MongoDB test database'
    : false
}, async (t) => {
  configureMongoDns();

  await mongoose.connect(process.env.TEST_MONGO_URI, {
    serverSelectionTimeoutMS: 15000
  });

  const databaseName = mongoose.connection.db.databaseName;

  assert.equal(
    databaseName,
    'palash_pizza_test',
    'Refusing to run cancellation tests outside palash_pizza_test'
  );

  const suffix = new mongoose.Types.ObjectId().toString();

  const createdUserIds = [];
  const createdOrderIds = [];
  const createdInventoryIds = [];

  try {
    const customer = await User.create({
      name: 'Cancellation Test Customer',
      email: `cancel-customer-${suffix}@example.test`,
      password: 'integration-test-password-only',
      role: 'user'
    });

    const admin = await User.create({
      name: 'Cancellation Test Admin',
      email: `cancel-admin-${suffix}@example.test`,
      password: 'integration-test-password-only',
      role: 'admin'
    });

    createdUserIds.push(customer._id, admin._id);

    const [ingredient] = await Inventory.create([{
      name: `cancel-ingredient-${suffix}`,
      category: 'cheese',
      stock: 5,
      threshold: 0,
      price: 10
    }]);

    createdInventoryIds.push(ingredient._id);

    const makeOrder = async ({
      user = customer,
      status = 'received',
      paymentStatus = 'cod_due',
      quantity = 2,
      ingredientQuantity = 3,
      ingredientId = ingredient._id,
      label
    }) => {
      const order = await Order.create({
        user: user._id,
        items: [{
          name: `Cancellation Test Pizza ${label}`,
          quantity,
          unitPrice: 30,
          ingredients: [{
            ingredient: ingredientId,
            name: 'Test cheese',
            category: 'cheese',
            quantity: ingredientQuantity,
            unitPrice: 10
          }]
        }],
        total: 30 * quantity,
        currency: 'SLE',
        paymentMethod: 'cash_on_delivery',
        paymentStatus,
        status,
        idempotencyKey: `cancel-${label}-${suffix}`,
        requestFingerprint: 'a'.repeat(64)
      });

      createdOrderIds.push(order._id);
      return order;
    };

    await t.test('customer cancels own received order and restores exact stock', async () => {
      const order = await makeOrder({ label: 'customer' });

      const before = await Inventory.findById(ingredient._id).lean();

      const result = await callCancel(
        order._id,
        customer._id,
        'user',
        'Customer requested cancellation'
      );

      const after = await Inventory.findById(ingredient._id).lean();
      const updatedOrder = await Order.findById(order._id);

      assert.equal(result.status, 200);
      assert.equal(updatedOrder.status, 'cancelled');
      assert.equal(updatedOrder.cancelledByRole, 'customer');
      assert.equal(String(updatedOrder.cancelledBy), String(customer._id));
      assert.equal(updatedOrder.cancellationReason, 'Customer requested cancellation');

      assert.equal(after.stock, before.stock + 6);
    });

    await t.test('admin can cancel an order already in the kitchen', async () => {
      const order = await makeOrder({
        label: 'admin',
        status: 'in_kitchen',
        quantity: 1,
        ingredientQuantity: 2
      });

      const before = await Inventory.findById(ingredient._id).lean();

      const result = await callCancel(
        order._id,
        admin._id,
        'admin',
        'Admin cancellation test'
      );

      const after = await Inventory.findById(ingredient._id).lean();
      const updatedOrder = await Order.findById(order._id);

      assert.equal(result.status, 200);
      assert.equal(updatedOrder.status, 'cancelled');
      assert.equal(updatedOrder.cancelledByRole, 'admin');
      assert.equal(after.stock, before.stock + 2);
    });

    await t.test('two simultaneous cancellation requests restore stock only once', async () => {
      const order = await makeOrder({
        label: 'concurrent',
        quantity: 2,
        ingredientQuantity: 4
      });

      const before = await Inventory.findById(ingredient._id).lean();

      const results = await Promise.all([
        callCancel(order._id, customer._id),
        callCancel(order._id, customer._id)
      ]);

      const after = await Inventory.findById(ingredient._id).lean();
      const updatedOrder = await Order.findById(order._id);

      assert.deepEqual(
        results.map(result => result.status).sort(),
        [200, 409]
      );

      assert.equal(updatedOrder.status, 'cancelled');
      assert.equal(after.stock, before.stock + 8);
    });

    await t.test('failed inventory restoration rolls back the order cancellation', async () => {
      const missingIngredientId = new mongoose.Types.ObjectId();

      const order = await makeOrder({
        label: 'rollback',
        ingredientId: missingIngredientId,
        quantity: 1,
        ingredientQuantity: 3
      });

      const before = await Inventory.findById(ingredient._id).lean();

      const result = await callCancel(order._id, customer._id);

      const after = await Inventory.findById(ingredient._id).lean();
      const updatedOrder = await Order.findById(order._id);

      assert.equal(result.status, 500);
      assert.equal(updatedOrder.status, 'received');
      assert.equal(updatedOrder.cancelledAt, null);
      assert.equal(after.stock, before.stock);
    });

    await t.test('paid order cannot be cancelled', async () => {
      const order = await makeOrder({
        label: 'paid',
        paymentStatus: 'paid'
      });

      const before = await Inventory.findById(ingredient._id).lean();

      const result = await callCancel(
        order._id,
        admin._id,
        'admin'
      );

      const after = await Inventory.findById(ingredient._id).lean();
      const updatedOrder = await Order.findById(order._id);

      assert.equal(result.status, 409);
      assert.equal(updatedOrder.status, 'received');
      assert.equal(after.stock, before.stock);
    });

  } finally {
    if (createdOrderIds.length) {
      await Order.deleteMany({
        _id: { $in: createdOrderIds }
      });
    }

    if (createdInventoryIds.length) {
      await Inventory.deleteMany({
        _id: { $in: createdInventoryIds }
      });
    }

    if (createdUserIds.length) {
      await User.deleteMany({
        _id: { $in: createdUserIds }
      });
    }

    await mongoose.disconnect();
  }
});
