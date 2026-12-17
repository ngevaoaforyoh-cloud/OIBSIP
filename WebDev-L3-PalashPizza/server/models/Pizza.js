const mongoose = require('mongoose');

const pizzaSchema = new mongoose.Schema({
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  },

  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80,
  },

  category: {
    type: String,
    required: true,
    trim: true,
    maxlength: 40,
  },

  badge: {
    type: String,
    trim: true,
    maxlength: 40,
    default: '',
  },

  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500,
  },

  image: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000,
  },

  ingredients: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Inventory',
    required: true,
  }],

  isAvailable: {
    type: Boolean,
    default: true,
  },

}, { timestamps: true, bufferCommands: false });

pizzaSchema.index({ isAvailable: 1, category: 1 });

module.exports = mongoose.model('Pizza', pizzaSchema);