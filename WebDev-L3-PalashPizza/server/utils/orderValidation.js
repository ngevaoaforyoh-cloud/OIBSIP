const mongoose = require('mongoose');

const validateSelectedIngredients = (items) => {
  if (!Array.isArray(items) || items.length < 2 || items.length > 30) throw Object.assign(new Error('Choose a base, sauce, cheese, and up to 27 toppings'), { status: 400 });
  const quantities = new Map();
  for (const row of items) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || Object.keys(row).some((key) => !['id', 'quantity'].includes(key)) || !mongoose.isValidObjectId(row.id) || !Number.isInteger(row.quantity) || row.quantity !== 1) {
      throw Object.assign(new Error('Each ingredient must contain only a valid id and quantity one'), { status: 400 });
    }
    if (quantities.has(row.id)) throw Object.assign(new Error('Duplicate ingredients are not allowed'), { status: 400 });
    quantities.set(row.id, row.quantity);
  }
  return [...quantities.keys()];
};

const validateCheckout = ({ items, paymentMethod, idempotencyKey }) => {
  const ingredientIds = validateSelectedIngredients(items);
  if (!['cash_on_delivery', 'simulated_online'].includes(paymentMethod)) {
    throw Object.assign(new Error('Choose cash on delivery or simulated online payment'), { status: 400 });
  }
  if (typeof idempotencyKey !== 'string' || !/^[\w-]{16,100}$/.test(idempotencyKey)) {
    throw Object.assign(new Error('A valid checkout request key is required'), { status: 400 });
  }
  return ingredientIds;
};

module.exports = { validateSelectedIngredients, validateCheckout };
