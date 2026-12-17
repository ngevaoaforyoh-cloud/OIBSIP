const cron = require('node-cron');
const Inventory = require('../models/Inventory');
const sendEmail = require('./sendEmail');
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const checkLowStock = async () => {
  try {
    const lowItems = await Inventory.find({
      $expr: { $lt: ['$stock', '$threshold'] },
      lowStockAlertSent: false,
    });

    if (!lowItems.length) return;

    const adminEmail = process.env.ADMIN_EMAIL;
    if (!adminEmail) {
      console.warn('[LowStock Cron] ADMIN_EMAIL not configured.');
      return;
    }

    const rows = lowItems
      .map(
        (item) =>
          `<li><strong>${escapeHtml(item.name)}</strong> (${escapeHtml(item.category)}): <b>${item.stock}</b> left (Threshold: ${item.threshold})</li>`
      )
      .join('');

    const sent = await sendEmail({
      to: adminEmail,
      subject: `Low Stock Alert: ${lowItems.length} Ingredient(s) Below Threshold`,
      html: `<p>The following inventory items are below their threshold:</p><ul>${rows}</ul><p>Please restock in the Admin Inventory Dashboard.</p>`,
    });

    if (sent) {
      const ids = lowItems.map((i) => i._id);
      await Inventory.updateMany({ _id: { $in: ids } }, { $set: { lowStockAlertSent: true } });
      console.log(`[LowStock Cron] Sent alert for ${lowItems.length} item(s).`);
    }
  } catch (err) {
    console.error('[LowStock Cron Error]:', err.message);
  }
};

const startLowStockCron = () => {
  cron.schedule('0 * * * *', checkLowStock);
  setTimeout(checkLowStock, 10000);
};

module.exports = { startLowStockCron, checkLowStock };
