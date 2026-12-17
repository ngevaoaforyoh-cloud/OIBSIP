const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { createOrderHandler } = require('../controllers/checkoutController');

const fixture = (source = [
  { name: 'Test base', category: 'base', price: 10.25 },
  { name: 'Test sauce', category: 'sauce', price: 4.5 },
  { name: 'Test cheese', category: 'cheese', price: 7.25 },
]) => {
  const userId = new mongoose.Types.ObjectId();
  const inventory = source.map(item => ({ ...item, _id: new mongoose.Types.ObjectId(), stock: 2 }));
  const orders = [];
  const query = (value) => ({ select() { return this; }, session() { return Promise.resolve(value); }, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
  const OrderModel = {
    findOne: (filter) => query(orders.find(order => String(order.user) === String(filter.user) && order.idempotencyKey === filter.idempotencyKey) || null),
    create: async ([data]) => {
      const order = { ...data, _id: new mongoose.Types.ObjectId(), status: 'received', createdAt: new Date(), toObject() { return { ...this }; } };
      orders.push(order);
      return [order];
    },
  };
  const InventoryModel = { find: (filter) => query(inventory.filter(item => {
    const byId = filter._id?.$in?.some(id => String(id) === String(item._id));
    const byName = filter.name?.$in?.includes(item.name) || filter.$or?.some(part => part.name?.$in?.includes(item.name) || part._id?.$in?.some(id => String(id) === String(item._id)));
    return byId || byName;
  })) };
  const mongooseClient = { startSession: async () => ({ withTransaction: async (callback) => callback(), endSession: async () => {} }) };
  const deductStock = async (id, quantity) => {
    const item = inventory.find(candidate => String(candidate._id) === String(id));
    if (!item || item.stock < quantity) return false;
    item.stock -= quantity;
    return true;
  };
  return { userId, inventory, orders, OrderModel, InventoryModel, mongooseClient, deductStock };
};

const request = (deps, userId, body) => new Promise((resolve, reject) => {
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { resolve({ status: this.statusCode, body }); return this; } };
  createOrderHandler(deps)({ user: { _id: userId }, body }, res, reject);
});

test('COD and simulated checkout create clear, idempotent orders with SLE totals', async () => {
  const state = fixture();
  const PizzaModel = {
  find: () => ({
    populate() {
      return this;
    },
    session() {
      return Promise.resolve([{
        slug: 'red-green',
        name: 'The Red & Green',
        image: 'test-pizza.jpg',
        isAvailable: true,
        ingredients: state.inventory
      }]);
    }
  })
};

const deps = {
  mongooseClient: state.mongooseClient,
  InventoryModel: state.InventoryModel,
  PizzaModel,
  OrderModel: state.OrderModel,
  deductStock: state.deductStock
};
  const items = state.inventory.map(item => ({ id: item._id.toString(), quantity: 1 }));
  const codBody = { items, paymentMethod: 'cash_on_delivery', idempotencyKey: 'cod-key-123456789012' };
  const cod = await request(deps, state.userId, codBody);
  assert.equal(cod.status, 201);
  assert.equal(cod.body.order.paymentStatus, 'cod_due');
  assert.equal(cod.body.order.paymentMethod, 'cash_on_delivery');
  assert.equal(cod.body.order.currency, 'SLE');
  assert.equal(cod.body.order.total, 22);
  assert.equal('idempotencyKey' in cod.body.order, false);

  const retry = await request(deps, state.userId, codBody);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.duplicate, true);
  assert.equal(state.orders.length, 1);

  const demo = await request(deps, state.userId, { items, paymentMethod: 'simulated_online', idempotencyKey: 'demo-key-123456789012' });
  assert.equal(demo.status, 201);
  assert.equal(demo.body.order.paymentStatus, 'demo_paid');
  assert.equal(demo.body.demonstration, true);
  assert.match(demo.body.message, /No real payment was processed/);
  assert.equal(state.orders.length, 2);
  assert.ok(state.inventory.every(item => item.stock === 0));
});

test('menu cart snapshots delivery details and deducts each recipe ingredient by quantity', async () => {
  const source = [
    { name: 'Classic Hand-Tossed', category: 'base', price: 6 },
    { name: 'Classic Marinara', category: 'sauce', price: 1 },
    { name: 'Mozzarella', category: 'cheese', price: 2 },
    { name: 'Bell Peppers', category: 'veggie', price: 1 },
    { name: 'Red Onions', category: 'veggie', price: 1 },
  ];
  const state = fixture(source);

const PizzaModel = {
  find: () => ({
    populate() {
      return this;
    },
    session() {
      return Promise.resolve([{
        slug: 'red-green',
        name: 'The Red & Green',
        image: 'test-pizza.jpg',
        isAvailable: true,
        ingredients: state.inventory
      }]);
    }
  })
};

const deps = {
  mongooseClient: state.mongooseClient,
  InventoryModel: state.InventoryModel,
  PizzaModel,
  OrderModel: state.OrderModel,
  deductStock: state.deductStock
};
  const response = await request(deps, state.userId, {
    pizzas: [{ productId: 'red-green', quantity: 2 }],
    delivery: { name: '  Customer  ', phone: '+232 76 000 000', address: '  Freetown, Sierra Leone  ', instructions: '' },
    paymentMethod: 'cash_on_delivery',
    idempotencyKey: 'menu-key-123456789012',
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.order.total, 22);
  assert.equal(response.body.order.items[0].quantity, 2);
  assert.equal(response.body.order.items[0].name, 'The Red & Green');
  assert.equal(response.body.order.delivery.name, 'Customer');
  assert.ok(state.inventory.every(item => item.stock === 0));
});
