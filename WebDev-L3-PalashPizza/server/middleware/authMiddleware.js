const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { SESSION_COOKIE_NAME } = require('../utils/sessionCookie');

const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const token = req.cookies?.[SESSION_COOKIE_NAME] || (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null);
    if (!token) {
      return res.status(401).json({ message: 'Not authorized, token missing' });
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id).select('+sessionVersion');
    if (!user) {
      return res.status(401).json({ message: 'User account not found' });
    }
    if (decoded.sv !== user.sessionVersion) return res.status(401).json({ message: 'Session expired. Please sign in again.' });

    req.user = user;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access required' });
  }
  next();
};

module.exports = { protect, adminOnly };
