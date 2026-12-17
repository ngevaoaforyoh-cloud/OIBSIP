const mongoose = require('mongoose');

const databaseReady = (req, res, next) => {
  const path = req.path;
  const method = req.method;

  const databaseRoutes = [
    // Authentication
    ['POST', /^\/auth\/(register|verify-email|resend-verification|login|forgot-password|logout)$/],
    ['POST', /^\/auth\/reset-password\/[^/]+$/],
    ['GET', /^\/auth\/me$/],
    ['PATCH', /^\/auth\/profile$/],

    // Menu
    ['GET', /^\/(menu|inventory)$/],
    ['GET', /^\/menu\/manage$/],
    ['POST', /^\/menu$/],
    ['PUT', /^\/menu\/[^/]+$/],
    ['PATCH', /^\/menu\/[^/]+\/availability$/],
    ['DELETE', /^\/menu\/[^/]+$/],

    // Orders and inventory
    ['POST', /^\/orders\/payment$/],
    ['GET', /^\/orders$/],
    ['PATCH', /^\/orders\/[^/]+\/(cancel|status)$/],
    ['PATCH', /^\/inventory\/[^/]+$/],
  ];

  const requiresDatabase = databaseRoutes.some(
    ([routeMethod, routePattern]) =>
      method === routeMethod && routePattern.test(path)
  );

  if (!requiresDatabase) {
    return next();
  }

  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      message: 'Database is temporarily unavailable. Please try again shortly.',
    });
  }

  next();
};

module.exports = databaseReady;