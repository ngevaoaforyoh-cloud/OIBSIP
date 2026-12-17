const Order = require('../models/Order');
const nodeCron = require('node-cron');

const expirePendingOrders = async () => {
  const expiresBefore = new Date(Date.now() - 30 * 60 * 1000);
  const result = await Order.updateMany({ paymentStatus: 'pending', createdAt: { $lt: expiresBefore } }, { $set: { paymentStatus: 'failed' } });
  return result.modifiedCount;
};

const startOrderCleanup = () => nodeCron.schedule('*/5 * * * *', () => expirePendingOrders().catch((error) => console.error('[Order cleanup]', error.message)));

module.exports = { expirePendingOrders, startOrderCleanup };
