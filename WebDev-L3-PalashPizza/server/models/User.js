const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  phone: { type: String, trim: true, maxlength: 25 },
  savedAddresses: [{ label: { type: String, required: true, trim: true, maxlength: 40 }, address: { type: String, required: true, trim: true, maxlength: 300 } }],
  preferredPaymentMethod: { type: String, enum: ['cash_on_delivery', 'simulated_online'], default: 'cash_on_delivery' },
  password: { type: String, required: true, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
  sessionVersion: { type: Number, default: 0, select: false },
  isVerified: { type: Boolean, default: false },
  verificationToken: { type: String, select: false },
  verificationTokenExpires: { type: Date, select: false },
  resetPasswordToken: { type: String, select: false },
  resetPasswordExpires: { type: Date, select: false },
}, { timestamps: true, bufferCommands: false });

module.exports = mongoose.model('User', userSchema);
