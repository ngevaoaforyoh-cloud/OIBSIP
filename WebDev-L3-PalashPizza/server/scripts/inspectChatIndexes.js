const path = require('node:path');

require('dotenv').config({
  path: path.join(__dirname, '..', '.env'),
  quiet: true
});

const mongoose = require('mongoose');
const connectDB = require('../config/db');

async function inspectChatIndexes() {
  try {
    await connectDB();

    const db = mongoose.connection.db;
    const conversations = db.collection('conversations');

    console.log('\n=== CONVERSATION INDEX INSPECTION ===');
    console.log('Database:', mongoose.connection.name);

    const indexes = await conversations.listIndexes().toArray();

    indexes.forEach(index => {
      console.log('\nIndex:', index.name);
      console.log('Keys:', JSON.stringify(index.key));
      console.log('Unique:', index.unique || false);
      console.log(
        'Partial filter:',
        JSON.stringify(index.partialFilterExpression || null)
      );
    });

    const requiredIndex = indexes.find(
      index => index.name === 'unique_open_registered_customer_conversation'
    );

    console.log('\n=== REQUIRED INDEX CHECK ===');

    if (
      requiredIndex &&
      requiredIndex.unique === true &&
      requiredIndex.key.customer === 1 &&
      requiredIndex.partialFilterExpression?.customerType === 'registered' &&
      requiredIndex.partialFilterExpression?.status === 'open'
    ) {
      console.log('PASS: Required unique index is correctly configured.');
    } else {
      console.log('FAIL: Required unique index is missing or incorrectly configured.');
    }

  } catch (error) {
    console.error('Inspection failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

inspectChatIndexes();