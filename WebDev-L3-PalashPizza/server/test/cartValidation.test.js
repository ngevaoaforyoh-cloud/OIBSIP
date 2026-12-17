const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { validateCartCheckout } = require('../utils/cartValidation');
const { getMenuWithStock } = require('../utils/menuCatalog');
const { validateProfile } = require('../utils/profileValidation');

const delivery = { name: 'Customer', phone: '+232 76 000 000', address: 'Freetown, Sierra Leone', instructions: '' };

test('cart checkout validates menu IDs, bounded quantities, delivery fields, and supported payment choices', () => {
  const request = { pizzas: [{ productId: 'red-green', quantity: 2 }], delivery, paymentMethod: 'cash_on_delivery', idempotencyKey: 'cart-checkout-12345678' };
  assert.deepEqual(validateCartCheckout(request).pizzas, request.pizzas);
  assert.equal(validateCartCheckout(request).delivery.address, delivery.address);
  assert.throws(() => validateCartCheckout({ ...request, pizzas: [{ productId: 'Not A Menu Item', quantity: 1 }] }), { status: 400 });
  assert.throws(() => validateCartCheckout({ ...request, pizzas: [{ productId: 'red-green', quantity: 11 }] }), { status: 400 });
  assert.throws(() => validateCartCheckout({ ...request, pizzas: [{ productId: 'red-green', quantity: 1, price: 0 }] }), { status: 400 });
  assert.throws(() => validateCartCheckout({ ...request, delivery: { ...delivery, isAdmin: true } }), { status: 400 });
  assert.throws(() => validateCartCheckout({ ...request, paymentMethod: 'bank_transfer' }), { status: 400 });
});

test('custom cart pizzas require valid unique inventory IDs', () => {
  const first = new mongoose.Types.ObjectId().toString();
  const second = new mongoose.Types.ObjectId().toString();
  const third = new mongoose.Types.ObjectId().toString();
  const input = { pizzas: [{ productId: 'custom', ingredients: [third, first, second], quantity: 1 }], delivery, paymentMethod: 'simulated_online', idempotencyKey: 'custom-checkout-123456' };
  assert.deepEqual(validateCartCheckout(input).pizzas[0].ingredients, [first, second, third].sort());
  assert.throws(() => validateCartCheckout({ ...input, pizzas: [{ ...input.pizzas[0], ingredients: [first, first, second] }] }), { status: 400 });
});

test('server menu prices are derived from current inventory values', () => {
  const inventory = [
    { _id: 'base', name: 'Classic Hand-Tossed', category: 'base', price: 6, stock: 10 },
    { _id: 'sauce', name: 'Classic Marinara', category: 'sauce', price: 1, stock: 10 },
    { _id: 'cheese', name: 'Mozzarella', category: 'cheese', price: 2, stock: 10 },
    { _id: 'pepper', name: 'Bell Peppers', category: 'veggie', price: 1, stock: 10 },
    { _id: 'onion', name: 'Red Onions', category: 'veggie', price: 1, stock: 10 },
  ];
  const pizza = getMenuWithStock(inventory).find(item => item.id === 'red-green');
  assert.equal(pizza.price, 11);
  assert.equal(pizza.available, true);
  assert.equal(getMenuWithStock(inventory.map(item => item.name === 'Mozzarella' ? { ...item, stock: 0 } : item)).find(item => item.id === 'red-green').available, false);
});

test('profile updates validate identity, phone, payment preference, and up to five saved addresses', () => {
  const valid = validateProfile({ name: 'Pizza Customer', phone: '+232 76 000 000', preferredPaymentMethod: 'cash_on_delivery', savedAddresses: [{ label: 'Home', address: 'Freetown, Sierra Leone' }] });
  assert.equal(valid.name, 'Pizza Customer');
  assert.equal(valid.savedAddresses.length, 1);
  assert.throws(() => validateProfile({ ...valid, preferredPaymentMethod: 'card' }), { status: 400 });
  assert.throws(() => validateProfile({ ...valid, savedAddresses: Array.from({ length: 6 }, () => ({ label: 'Home', address: 'Freetown, Sierra Leone' })) }), { status: 400 });
});
