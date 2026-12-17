const Inventory = require('../models/Inventory');

const INITIAL_ITEMS = [
  { name: 'Classic Hand-Tossed', category: 'base', stock: 40, threshold: 20, price: 6 },
  { name: 'Thin Crust', category: 'base', stock: 35, threshold: 20, price: 6 },
  { name: 'Cheese Burst Crust', category: 'base', stock: 25, threshold: 20, price: 9 },
  { name: 'Whole Wheat Crust', category: 'base', stock: 30, threshold: 20, price: 7 },
  { name: 'Gluten-Free Crust', category: 'base', stock: 18, threshold: 20, price: 8 },

  { name: 'Classic Marinara', category: 'sauce', stock: 45, threshold: 20, price: 1 },
  { name: 'Spicy Arrabbiata', category: 'sauce', stock: 30, threshold: 20, price: 1.5 },
  { name: 'Creamy Garlic Alfredo', category: 'sauce', stock: 28, threshold: 20, price: 2 },
  { name: 'Smoky BBQ Sauce', category: 'sauce', stock: 32, threshold: 20, price: 1.5 },
  { name: 'Basil Pesto', category: 'sauce', stock: 22, threshold: 20, price: 2 },

  { name: 'Mozzarella', category: 'cheese', stock: 50, threshold: 20, price: 2 },
  { name: 'Cheddar Blend', category: 'cheese', stock: 35, threshold: 20, price: 2.5 },
  { name: 'Parmesan', category: 'cheese', stock: 25, threshold: 20, price: 3 },

  { name: 'Bell Peppers', category: 'veggie', stock: 40, threshold: 20, price: 1 },
  { name: 'Red Onions', category: 'veggie', stock: 45, threshold: 20, price: 1 },
  { name: 'Black Olives', category: 'veggie', stock: 30, threshold: 20, price: 1.5 },
  { name: 'Mushrooms', category: 'veggie', stock: 28, threshold: 20, price: 1.5 },
  { name: 'Sweet Corn', category: 'veggie', stock: 38, threshold: 20, price: 1 },
  { name: 'Jalapenos', category: 'veggie', stock: 26, threshold: 20, price: 1 },
];

const seedInventory = async () => {
  try {
    for (const item of INITIAL_ITEMS) {
      await Inventory.updateOne(
        { name: item.name },
        { $setOnInsert: item },
        { upsert: true }
      );
    }
    console.log('Inventory seeded/verified.');
  } catch (err) {
    console.error('Inventory seed error:', err.message);
    throw err;
  }
};

module.exports = seedInventory;
