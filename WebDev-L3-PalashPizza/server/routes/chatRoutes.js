const express = require('express');

const {
  createGuestConversation,
  getGuestMessages,
  sendGuestMessage,
  createCustomerConversation,
  getCustomerConversations,
  getCustomerMessages,
  sendCustomerMessage,
  getAdminConversations,
  getAdminSupportStatistics,
  getAdminMessages,
  sendAdminMessage,
  updateConversationStatus
} = require('../controllers/chatController');

const {
  guestChatAccess
} = require('../middleware/chatAccess');

const {
  protect,
  adminOnly
} = require('../middleware/authMiddleware');

const {
  rateLimit,
  validateBody
} = require('../middleware/requestSecurity');

const router = express.Router();

// GUEST SUPPORT

router.post(
  '/guest',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 5 }),
  validateBody(['name', 'email']),
  createGuestConversation
);

router.get(
  '/guest/:id/messages',
  rateLimit({ max: 60 }),
  guestChatAccess,
  getGuestMessages
);

router.post(
  '/guest/:id/messages',
  rateLimit({ windowMs: 60 * 1000, max: 20 }),
  validateBody(['message']),
  guestChatAccess,
  sendGuestMessage
);

// REGISTERED CUSTOMER SUPPORT

router.post(
  '/conversations',
  protect,
  rateLimit({ windowMs: 15 * 60 * 1000, max: 5 }),
  createCustomerConversation
);

router.get(
  '/conversations',
  protect,
  rateLimit({ max: 60 }),
  getCustomerConversations
);

router.get(
  '/conversations/:id/messages',
  protect,
  rateLimit({ max: 60 }),
  getCustomerMessages
);

router.post(
  '/conversations/:id/messages',
  protect,
  rateLimit({ windowMs: 60 * 1000, max: 20 }),
  validateBody(['message']),
  sendCustomerMessage
);

// --------------------------------------------------
// ADMIN SUPPORT
// --------------------------------------------------

// GET ALL SUPPORT CONVERSATIONS
router.get(
  '/admin/conversations',
  protect,
  adminOnly,
  rateLimit({ max: 60 }),
  getAdminConversations
);
// GET SUPPORT DASHBOARD STATISTICS
router.get(
  '/admin/statistics',
  protect,
  adminOnly,
  rateLimit({ max: 60 }),
  getAdminSupportStatistics
);
// GET MESSAGES IN A CONVERSATION
router.get(
  '/admin/conversations/:id/messages',
  protect,
  adminOnly,
  rateLimit({ max: 60 }),
  getAdminMessages
);

// SEND ADMIN REPLY
router.post(
  '/admin/conversations/:id/messages',
  protect,
  adminOnly,
  rateLimit({ windowMs: 60 * 1000, max: 30 }),
  validateBody(['message']),
  sendAdminMessage
);

// CLOSE OR REOPEN CONVERSATION
router.patch(
  '/admin/conversations/:id/status',
  protect,
  adminOnly,
  rateLimit({ windowMs: 60 * 1000, max: 20 }),
  validateBody(['status']),
  updateConversationStatus
);

module.exports = router;