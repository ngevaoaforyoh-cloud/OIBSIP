require('dotenv').config();
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const User = require('../models/User');
const { isEmail } = require('../middleware/requestSecurity');

const run = async () => {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!isEmail(email)) throw new Error('Set a valid ADMIN_EMAIL in server/.env');
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) throw new Error('ADMIN_PASSWORD must be 12 to 128 characters');
  await connectDB();
  const existing = await User.findOne({ email });
  if (existing && existing.role !== 'admin' && process.env.PROMOTE_EXISTING_CUSTOMER !== 'true') {
  throw new Error('Set PROMOTE_EXISTING_CUSTOMER=true to explicitly promote this customer account.');
}
  const passwordHash = await bcrypt.hash(password, 12);
  await User.updateOne({ email }, { $set: { name: existing?.name || 'Administrator', email, password: passwordHash, role: 'admin', isVerified: true }, $inc: { sessionVersion: 1 } }, { upsert: true, runValidators: true });
  console.log(`Admin account provisioned for ${email}`);
};

run().catch((error) => { console.error('Admin provisioning failed:', error.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
