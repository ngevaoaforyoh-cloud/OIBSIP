const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const {
  createCancelOrderHandler
} = require('../controllers/shopController');

const CUSTOMER_ID = '111111111111111111111111';
const OTHER_USER_ID = '222222222222222222222222';
const ADMIN_ID = '333333333333333333333333';
const ORDER_ID = '444444444444444444444444';
const INGREDIENT_ID = '555555555555555555555555';

const makeOrder = (overrides = {}) => ({
  _id: ORDER_ID,
  user: CUSTOMER_ID,
  status: 'received',
  paymentStatus: 'cod_due',
  items: [
    {
      name: 'Palash Supreme',
      quantity: 2,
      ingredients: [
        {
          ingredient: INGREDIENT_ID,
          quantity: 3
        }
      ]
    }
  ],
  ...overrides
});

const createHarness = (initialOrder = makeOrder(), options = {}) => {
  let order = structuredClone(initialOrder);
  let restoredQuantities = [];
  let transactionCount = 0;

  const session = {
    async withTransaction(callback) {
      const orderSnapshot = structuredClone(order);
      const stockSnapshot = [...restoredQuantities];

      transactionCount++;

      try {
        await callback();
      } catch (error) {
        order = orderSnapshot;
        restoredQuantities = stockSnapshot;
        throw error;
      }
    },

    async endSession() {}
  };

  const OrderModel = {
    async findOneAndUpdate(filter, update) {
      const statusMatches = filter.status.$in.includes(order.status);
      const paymentMatches = order.paymentStatus !== 'paid';
      const ownerMatches = !filter.user || String(filter.user) === String(order.user);

      if (
        String(filter._id) !== ORDER_ID ||
        !statusMatches ||
        !paymentMatches ||
        !ownerMatches
      ) {
        return null;
      }

      order = {
        ...order,
        ...update.$set
      };

      return structuredClone(order);
    },

    findById(id) {
      return {
        async session() {
          return String(id) === ORDER_ID
            ? structuredClone(order)
            : null;
        }
      };
    }
  };

  const restoreStock = async (ingredientId, quantity) => {
    if (options.failRestoration) {
      throw new Error('Simulated inventory restoration failure');
    }

    restoredQuantities.push({
      ingredientId,
      quantity
    });

    return true;
  };

  const handler = createCancelOrderHandler({
    mongooseClient: {
      isValidObjectId: mongoose.isValidObjectId,
      startSession: async () => session
    },
    OrderModel,
    restoreStock
  });

  const makeRequest = (role = 'customer', userId = CUSTOMER_ID) => ({
    params: { id: ORDER_ID },
    user: {
      _id: userId,
      role
    },
    body: {}
  });

  const callHandler = (req) => new Promise((resolve) => {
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

    handler(req, res, (error) => {
      resolve({
        status: error.status || 500,
        body: {
          message: error.message
        }
      });
    });
  });

  return {
    callHandler,
    makeRequest,
    getOrder: () => order,
    getRestoredQuantities: () => restoredQuantities,
    getTransactionCount: () => transactionCount
  };
};

test('customer can cancel their own received order', async () => {
  const harness = createHarness();

  const result = await harness.callHandler(
    harness.makeRequest()
  );

  assert.equal(result.status, 200);
  assert.equal(harness.getOrder().status, 'cancelled');
  assert.equal(harness.getOrder().cancelledByRole, 'customer');
  assert.equal(harness.getRestoredQuantities().length, 1);
});

test('customer cannot cancel another customer order', async () => {
  const harness = createHarness();

  const result = await harness.callHandler(
    harness.makeRequest('customer', OTHER_USER_ID)
  );

  assert.equal(result.status, 404);
  assert.equal(harness.getOrder().status, 'received');
  assert.equal(harness.getRestoredQuantities().length, 0);
});

test('customer cannot cancel an order already in the kitchen', async () => {
  const harness = createHarness(
    makeOrder({ status: 'in_kitchen' })
  );

  const result = await harness.callHandler(
    harness.makeRequest()
  );

  assert.equal(result.status, 403);
  assert.equal(harness.getOrder().status, 'in_kitchen');
  assert.equal(harness.getRestoredQuantities().length, 0);
});

test('admin can cancel an order already in the kitchen', async () => {
  const harness = createHarness(
    makeOrder({ status: 'in_kitchen' })
  );

  const result = await harness.callHandler(
    harness.makeRequest('admin', ADMIN_ID)
  );

  assert.equal(result.status, 200);
  assert.equal(harness.getOrder().status, 'cancelled');
  assert.equal(harness.getOrder().cancelledByRole, 'admin');
});

test('paid orders cannot be automatically cancelled', async () => {
  const harness = createHarness(
    makeOrder({ paymentStatus: 'paid' })
  );

  const result = await harness.callHandler(
    harness.makeRequest('admin', ADMIN_ID)
  );

  assert.equal(result.status, 409);
  assert.equal(harness.getOrder().status, 'received');
  assert.equal(harness.getRestoredQuantities().length, 0);
});

test('dispatched and delivered orders cannot be cancelled', async (t) => {
  for (const status of ['sent_to_delivery', 'delivered']) {
    await t.test(status, async () => {
      const harness = createHarness(
        makeOrder({ status })
      );

      const result = await harness.callHandler(
        harness.makeRequest('admin', ADMIN_ID)
      );

      assert.equal(result.status, 409);
      assert.equal(harness.getOrder().status, status);
      assert.equal(harness.getRestoredQuantities().length, 0);
    });
  }
});

test('inventory restoration uses the exact ingredient quantity', async () => {
  const harness = createHarness();

  const result = await harness.callHandler(
    harness.makeRequest()
  );

  assert.equal(result.status, 200);

  assert.deepEqual(
    harness.getRestoredQuantities(),
    [{
      ingredientId: INGREDIENT_ID,
      quantity: 6
    }]
  );
});

test('failed inventory restoration rolls back cancellation', async () => {
  const harness = createHarness(
    makeOrder(),
    { failRestoration: true }
  );

  const result = await harness.callHandler(
    harness.makeRequest()
  );

  assert.equal(result.status, 500);
  assert.equal(harness.getOrder().status, 'received');
  assert.equal(harness.getRestoredQuantities().length, 0);
});

test('repeated cancellation does not restore inventory twice', async () => {
  const harness = createHarness();

  const firstResult = await harness.callHandler(
    harness.makeRequest()
  );

  const secondResult = await harness.callHandler(
    harness.makeRequest()
  );

  assert.equal(firstResult.status, 200);
  assert.equal(secondResult.status, 409);
  assert.equal(harness.getOrder().status, 'cancelled');

  assert.equal(
    harness.getRestoredQuantities().length,
    1
  );
});

test('invalid order IDs are rejected before starting a transaction', async () => {
  const harness = createHarness();

  const request = harness.makeRequest();
  request.params.id = 'invalid-id';

  const result = await harness.callHandler(request);

  assert.equal(result.status, 400);
  assert.equal(harness.getTransactionCount(), 0);
});