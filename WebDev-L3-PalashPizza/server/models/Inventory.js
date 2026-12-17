const mongoose = require('mongoose');

const inventorySchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true, trim: true },
  category: { type: String, required: true, enum: ['base', 'sauce', 'cheese', 'veggie'] },
  stock: { type: Number, required: true, min: 0, default: 0 },
  threshold: { type: Number, required: true, min: 0, default: 20 },
  price: { type: Number, required: true, min: 0 },
  lowStockAlertSent: { type: Boolean, default: false },
}, { timestamps: true, bufferCommands: false });

module.exports = mongoose.model('Inventory', inventorySchema);
