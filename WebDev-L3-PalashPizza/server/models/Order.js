const mongoose = require('mongoose');

const orderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

  items: [{
    productId: String,
    name: { type: String, required: true },
    image: String,
    category: String,
    quantity: { type: Number, min: 1, required: true },
    unitPrice: { type: Number, min: 0, required: true },
    ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Inventory' },
    ingredients: [{
      ingredient: { type: mongoose.Schema.Types.ObjectId, ref: 'Inventory' },
      name: String,
      category: String,
      quantity: Number,
      unitPrice: Number
    }],
  }],

  total: { type: Number, required: true, min: 0 },
  currency: { type: String, required: true, default: 'SLE', uppercase: true, minlength: 3, maxlength: 3 },

  paymentMethod: {
    type: String,
    enum: ['cash_on_delivery', 'simulated_online'],
    required: true
  },

  idempotencyKey: { type: String, required: true, maxlength: 100, select: false },
  requestFingerprint: { type: String, required: true, maxlength: 64, select: false },

  status: {
    type: String,
    enum: ['received', 'in_kitchen', 'sent_to_delivery', 'delivered', 'cancelled'],
    default: 'received'
  },

  paymentStatus: {
    type: String,
    enum: ['cod_due', 'demo_paid', 'pending', 'paid', 'failed'],
    default: 'pending'
  },

  cancelledAt: { type: Date, default: null },
  cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  cancelledByRole: { type: String, enum: ['customer', 'admin'], default: null },
  cancellationReason: { type: String, maxlength: 300, default: null },

  delivery: {
    name: { type: String, maxlength: 80 },
    phone: { type: String, maxlength: 25 },
    address: { type: String, maxlength: 300 },
    instructions: { type: String, maxlength: 500 },
  },

}, { timestamps: true, bufferCommands: false });

orderSchema.index({ paymentStatus: 1, createdAt: 1 });

orderSchema.index(
  { user: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } }
  }
);

module.exports = mongoose.model('Order', orderSchema);