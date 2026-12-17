const mongoose = require('mongoose');
const dns = require('node:dns');

const DEFAULT_MONGODB_DNS_SERVERS = ['8.8.8.8', '8.8.4.4'];

const MAX_CONNECTION_ATTEMPTS = 4;
const INITIAL_RETRY_DELAY = 2000;

function configureMongoDns(configuredServers = process.env.MONGODB_DNS_SERVERS) {
  const servers = typeof configuredServers === 'string'
    ? configuredServers.split(',').map((server) => server.trim()).filter(Boolean)
    : [];

  const activeServers = servers.length
    ? servers
    : DEFAULT_MONGODB_DNS_SERVERS;

  dns.setServers(activeServers);
  return activeServers;
}

function getDatabaseName(uri, override = process.env.MONGO_DB_NAME) {
  if (override?.trim()) return override.trim();

  const uriDatabase = uri.match(
    /^mongodb(?:\+srv)?:\/\/[^/?#]+(?:\/([^?#]*))?/i
  )?.[1];

  return uriDatabase ? decodeURIComponent(uriDatabase) : 'palash_pizza';
}

function getAuthSource(uri) {
  const parsedUri = new URL(uri);

  if (parsedUri.searchParams.has('authSource')) return undefined;

  const uriDatabase = decodeURIComponent(
    parsedUri.pathname.replace(/^\/+/, '')
  );

  return uriDatabase || 'admin';
}

// Monitor MongoDB connection events.
const connection = mongoose.connection;

connection.on('connected', () => {
  console.log('[MongoDB] Connection established.');
});

connection.on('disconnected', () => {
  console.warn('[MongoDB] Connection lost. Mongoose will attempt recovery.');
});

connection.on('reconnected', () => {
  console.log('[MongoDB] Connection successfully restored.');
});

connection.on('error', (error) => {
  console.error('[MongoDB] Connection error:', error.message);
});

const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const connectDB = async () => {
  const uri = process.env.MONGO_URI;
  
  if (!uri) {
    throw new Error('MONGO_URI is required');
  }

  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  configureMongoDns();

  const options = {
    serverSelectionTimeoutMS: 15000,
    dbName: getDatabaseName(uri),
  };

  const authSource = getAuthSource(uri);

  if (authSource) {
    options.authSource = authSource;
  }

  let lastError;

  for (let attempt = 1; attempt <= MAX_CONNECTION_ATTEMPTS; attempt++) {
    try {
      await mongoose.connect(uri, options);
      console.log('[MongoDB] Connected successfully.');
      return mongoose.connection;
    } catch (error) {
      lastError = error;

      console.error(
        `[MongoDB] Connection attempt ${attempt}/${MAX_CONNECTION_ATTEMPTS} failed:`,
        error.message
      );

      if (attempt < MAX_CONNECTION_ATTEMPTS) {
        const delay = INITIAL_RETRY_DELAY * (2 ** (attempt - 1));

        console.log(`[MongoDB] Retrying in ${delay / 1000} seconds...`);

        await wait(delay);
      }
    }
  }

  throw lastError;
};

module.exports = connectDB;
module.exports.getDatabaseName = getDatabaseName;
module.exports.getAuthSource = getAuthSource;
module.exports.configureMongoDns = configureMongoDns;