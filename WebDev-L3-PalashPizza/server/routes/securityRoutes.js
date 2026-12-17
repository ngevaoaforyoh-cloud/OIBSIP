const express = require('express');
const { getSecurityLogs } = require('../controllers/securityController');
const { protect, adminOnly } = require('../middleware/authMiddleware');
const { rateLimit } = require('../middleware/requestSecurity');

const router = express.Router();

router.get(
  '/logs',
  rateLimit({ max: 30 }),
  protect,
  adminOnly,
  getSecurityLogs
);

module.exports = router;