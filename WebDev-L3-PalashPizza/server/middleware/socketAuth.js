
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const User = require('../models/User');
const Conversation = require('../models/Conversation');

const parseCookies = require('../utils/parseCookies');
const { SESSION_COOKIE_NAME } = require('../utils/sessionCookie');
const { hashGuestToken } = require('./chatAccess');

const reject = (message) => {
  const error = new Error(message);
  error.data = { code: 'AUTHENTICATION_FAILED' };
  return error;
};

const socketAuth = async (socket, next) => {
  try {
    const auth = socket.handshake.auth || {};

    // Guest authentication
    if (auth.type === 'guest') {
      const { conversationId, accessToken } = auth;

      if (
        !conversationId ||
        !accessToken ||
        !/^[a-f\d]{24}$/i.test(conversationId) ||
        typeof accessToken !== 'string' ||
        accessToken.length < 40 ||
        accessToken.length > 100
      ) {
        return next(reject('Invalid guest credentials.'));
      }

      const conversation = await Conversation.findOne({
        _id: conversationId,
        customerType: 'guest'
      }).select('+guest.accessTokenHash');

      if (
        !conversation ||
        !conversation.guest?.accessTokenHash ||
        !conversation.guest.accessTokenExpiresAt ||
        conversation.guest.accessTokenExpiresAt <= new Date()
      ) {
        return next(reject('Guest access expired or invalid.'));
      }

      const suppliedHash = Buffer.from(
        hashGuestToken(accessToken),
        'hex'
      );

      const storedHash = Buffer.from(
        conversation.guest.accessTokenHash,
        'hex'
      );

      if (
        suppliedHash.length !== storedHash.length ||
        !crypto.timingSafeEqual(suppliedHash, storedHash)
      ) {
        return next(reject('Guest access denied.'));
      }

      socket.data.chatIdentity = {
        type: 'guest',
        conversationId: conversation._id.toString()
      };

      return next();
    }

    // Registered customer and admin authentication
    const cookies = parseCookies(
      socket.handshake.headers.cookie || ''
    );

    const token = cookies[SESSION_COOKIE_NAME];

    if (typeof token !== 'string' || !token) {
      return next(reject('Authentication required.'));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id)
      .select('+sessionVersion');

    if (!user || decoded.sv !== user.sessionVersion) {
      return next(reject('Session expired. Please sign in again.'));
    }

    socket.data.user = user;

    socket.data.chatIdentity = {
      type: user.role === 'admin' ? 'admin' : 'registered',
      userId: user._id.toString()
    };

    return next();

  } catch (error) {
    return next(reject('Invalid or expired authentication.'));
  }
};

module.exports = socketAuth;