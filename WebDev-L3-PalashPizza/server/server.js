const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '.env'), quiet: true });
const http = require('http');
const { Server } = require('socket.io');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const shopRoutes = require('./routes/shopRoutes');
const securityRoutes = require('./routes/securityRoutes');
const chatRoutes = require('./routes/chatRoutes');

const { startLowStockCron } = require('./utils/lowStockCron');
const { startOrderCleanup } = require('./utils/orderCleanup');

const seedInventory = require('./utils/seedInventory');
const seedPizzas = require('./utils/seedPizzas');
const initializeChatDatabase = require('./utils/initializeChatDatabase');

const { rateLimit } = require('./middleware/requestSecurity');

const {
  inspectIntegrations,
  logPreflight,
  probeIntegrations,
} = require('./utils/startupPreflight');

const safeMongoErrorMessage = require('./utils/safeMongoError');
const parseCookies = require('./utils/parseCookies');

const app = express();

const integrationStatus = {
  ...inspectIntegrations(),
  mongodb: 'not-started',
};

let backgroundJobsStarted = false;

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim());

app.use(cors({ origin: allowedOrigins, credentials: true }));

app.use('/api/orders/webhook', express.raw({
  type: 'application/json',
  limit: '64kb',
}));

app.use(express.json({ limit: '20kb' }));

app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  max: 300,
}));

app.use((req, _res, next) => {
  req.cookies = parseCookies(req.headers.cookie);
  next();
});

// API liveness: confirms that the server is running.
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    integrations: integrationStatus,
  });
});

// Database readiness: confirms that MongoDB is connected.
app.get('/api/ready', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;

  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not-ready',
    integrations: integrationStatus,
  });
});
// Monitor MongoDB connection changes.
mongoose.connection.on('connected', () => {
  integrationStatus.mongodb = 'connected';
  console.log('[Health] MongoDB is connected.');
});

mongoose.connection.on('disconnected', () => {
  integrationStatus.mongodb = 'disconnected';
  console.warn('[Health] MongoDB connection lost.');
});

mongoose.connection.on('reconnected', () => {
  integrationStatus.mongodb = 'connected';
  console.log('[Health] MongoDB connection restored.');
});

mongoose.connection.on('connecting', () => {
  integrationStatus.mongodb = 'connecting';
});

mongoose.connection.on('error', (error) => {
  console.error('[MongoDB] Connection error:', error.message);
});

const databaseReady = require('./middleware/databaseReady');
const socketAuth = require('./middleware/socketAuth');

app.use('/api', databaseReady);

app.use('/api/auth', authRoutes);
app.use('/api/security', securityRoutes);
app.use('/api/support', chatRoutes);
app.use('/api', shopRoutes);

// Backend API fallback: never serve frontend files from Render.
app.use((req, res) => {
  return res.status(404).json({ message: 'Route not found' });
});
app.use((error, _req, res, _next) => {
  console.error('[API error]', error.message);

  const status = error.status
    || (
      error.type === 'entity.parse.failed'
      || error.name === 'ValidationError'
      || error.name === 'CastError'
        ? 400
        : error.code === 11000
          ? 409
          : 500
    );

  res.status(status).json({
    message: status === 500
      ? 'Internal server error'
      : error.code === 11000
        ? 'A record with that value already exists'
        : status === 400 && error.type === 'entity.parse.failed'
          ? 'Malformed JSON request'
          : status === 400 && error.name === 'ValidationError'
            ? 'Submitted data is invalid'
            : error.message,
  });
});

// Start background jobs only once.
const startBackgroundJobs = () => {
  if (backgroundJobsStarted) return;

  startLowStockCron();
  startOrderCleanup();

  backgroundJobsStarted = true;

  console.log('[Startup] Background jobs started.');
};

const initializeDatabase = async () => {
  try {
    await connectDB();

    integrationStatus.mongodb = 'connected';

    // Initialize support chat collections and indexes.
    await initializeChatDatabase();

    try {
      await seedInventory();
      await seedPizzas();

      console.log('[Startup] Database initialization completed.');
    } catch (error) {
      console.warn(
        '[Startup] Inventory or pizza initialization failed:',
        error.message
      );
    }

    startBackgroundJobs();

  } catch (error) {
    integrationStatus.mongodb = 'unavailable';

    console.warn(
      `[Startup] MongoDB unavailable (${error.name || 'connection error'}): ${safeMongoErrorMessage(error)}.`
    );

    console.warn(
      '[Startup] API remains available, but database operations may fail.'
    );
  }
};
const start = ({ port = Number(process.env.PORT) || 5000 } = {}) => {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error(
      'JWT_SECRET must be configured with at least 32 characters'
    );
  }

  if (process.env.NODE_ENV === 'production' && !process.env.CLIENT_URL) {
    throw new Error(
      'CLIENT_URL must be configured in production'
    );
  }

  const preflight = inspectIntegrations();

  Object.assign(integrationStatus, preflight, {
    mongodb: preflight.mongodb === 'configured'
      ? 'connecting'
      : preflight.mongodb,
  });

  logPreflight(preflight);

  const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
});
io.use(socketAuth);

io.on('connection', (socket) => {
  const identity = socket.data.chatIdentity;

  // Guests can access only their own conversation.
  if (identity.type === 'guest') {
    socket.join(`support:conversation:${identity.conversationId}`);
  }

  // Admins can access the admin inbox.
  if (identity.type === 'admin') {
    socket.join('support:admins');
  }

  // Registered customers must prove conversation ownership.
  socket.on('support:join', async (conversationId, callback) => {
    try {
      if (!mongoose.isValidObjectId(conversationId)) {
        return callback?.({ success: false });
      }

      const conversation = await mongoose.model('Conversation').findOne({
        _id: conversationId,
        customerType: 'registered',
        customer: identity.userId,
      }).select('_id');

      if (!conversation) {
        return callback?.({ success: false });
      }

      socket.join(`support:conversation:${conversationId}`);

      callback?.({ success: true });
    } catch {
      callback?.({ success: false });
    }
  });
});

app.set('io', io);
httpServer.listen(port, () => {
  console.log(`API listening on port ${port}`);
  console.log('Socket.IO server initialized');
});
  probeIntegrations(integrationStatus).catch(() => {
    console.warn(
      '[Preflight] Integration checks could not complete; API remains online.'
    );
  });

  if (preflight.mongodb === 'configured') {
    initializeDatabase();
  }

  return httpServer;
};

if (require.main === module) {
  try {
    start();
  } catch (error) {
    console.error('Startup failed:', error.message);
    process.exit(1);
  }
}

module.exports = { app, start };