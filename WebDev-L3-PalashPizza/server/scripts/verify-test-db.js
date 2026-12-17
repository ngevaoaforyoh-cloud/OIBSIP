const mongoose = require('mongoose');
const dns = require('node:dns');

async function verifyDatabase() {
  try {
    const uri = process.env.TEST_MONGO_URI;

    if (!uri) {
      throw new Error('TEST_MONGO_URI is missing');
    }

    const parsed = new URL(uri);
    const databaseName = decodeURIComponent(
      parsed.pathname.replace(/^\/+/, '')
    );

    if (databaseName !== 'palash_pizza_test') {
      throw new Error('STOP: Database must be palash_pizza_test');
    }

    dns.setServers(['8.8.8.8', '8.8.4.4']);

    await mongoose.connect(uri, {
      dbName: 'palash_pizza_test',
      serverSelectionTimeoutMS: 15000
    });

    const hello = await mongoose.connection.db
      .admin()
      .command({ hello: 1 });

    const topology = hello.setName
      ? 'replica set'
      : hello.msg === 'isdbgrid'
        ? 'sharded cluster'
        : 'standalone';

    console.log('Database:', mongoose.connection.name);
    console.log('MongoDB topology:', topology);

    if (topology === 'standalone') {
      throw new Error('Transactions are not supported');
    }

    console.log('Connection check successful.');

  } catch (error) {
    console.error('Connection check failed:', error.message);
    process.exitCode = 1;

  } finally {
    await mongoose.disconnect();
  }
}

verifyDatabase();