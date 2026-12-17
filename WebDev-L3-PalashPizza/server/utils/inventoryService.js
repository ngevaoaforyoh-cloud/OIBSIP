const Inventory = require('../models/Inventory');

const createStockDeductor = (InventoryModel) => async (ingredientId, quantity, session) => {
  const result = await InventoryModel.updateOne(
    { _id: ingredientId, stock: { $gte: quantity } },
    { $inc: { stock: -quantity }, $set: { lowStockAlertSent: false } },
    session ? { session } : {},
  );

  return result.modifiedCount === 1;
};

const createStockRestorer = (InventoryModel) => async (ingredientId, quantity, session) => {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Invalid inventory restoration quantity');
  }

  const result = await InventoryModel.updateOne(
    { _id: ingredientId },
    {
      $inc: { stock: quantity },
      $set: { lowStockAlertSent: false }
    },
    session ? { session } : {},
  );

  return result.matchedCount === 1;
};

const decrementStockAtomically = createStockDeductor(Inventory);
const restoreStockAtomically = createStockRestorer(Inventory);

module.exports = {
  createStockDeductor,
  createStockRestorer,
  decrementStockAtomically,
  restoreStockAtomically
};