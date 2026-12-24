
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');

const hashGuestToken = (token) => crypto
  .createHash('sha256')
  .update(token)
  .digest('hex');

const guestChatAccess = async (req, res, next) => {
  try {
    const { id } = req.params;

    // Validate the conversation ID before querying MongoDB.
    if (!mongoose.isValidObjectId(id)) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    const token = req.headers['x-guest-access-token'];

    if (
      typeof token !== 'string' ||
      token.length < 40 ||
      token.length > 100
    ) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    // Retrieve the conversation and explicitly include the hidden token hash.
    const conversation = await Conversation.findOne({
      _id: id,
      customerType: 'guest'
    }).select('+guest.accessTokenHash');

    if (!conversation || !conversation.guest?.accessTokenHash) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    // Reject expired guest access tokens.
    if (
      !conversation.guest.accessTokenExpiresAt ||
      conversation.guest.accessTokenExpiresAt <= new Date()
    ) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    const suppliedHash = Buffer.from(hashGuestToken(token), 'hex');
    const storedHash = Buffer.from(
      conversation.guest.accessTokenHash,
      'hex'
    );

    // Compare hashes using a timing-safe comparison.
    if (
      suppliedHash.length !== storedHash.length ||
      !crypto.timingSafeEqual(suppliedHash, storedHash)
    ) {
      return res.status(404).json({
        message: 'Conversation not found.'
      });
    }

    // Attach the authorized conversation to the request.
    req.conversation = conversation;

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = {
  guestChatAccess,
  hashGuestToken
};