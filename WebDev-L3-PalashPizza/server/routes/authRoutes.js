const express = require('express');
const {
  registerUser,
  verifyEmail,
  loginUser,
  changePassword,
  forgotPassword,
  resetPassword,
  resendVerification,
  getCurrentUser,
  updateProfile,
  logoutUser,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const { rateLimit, validateBody, isEmail } = require('../middleware/requestSecurity');

const router = express.Router();

const authLimit = rateLimit(process.env.NODE_ENV === 'development' ? { windowMs: 60 * 1000, max: 40 } : { max: 12 });
router.post('/register', authLimit, validateBody(['name', 'email', 'password']), registerUser);
router.post('/verify-email', authLimit, validateBody(['token']), verifyEmail);
router.post('/resend-verification', rateLimit({ max: 5 }), validateBody(['email']), (req, res, next) => isEmail(req.body.email) ? resendVerification(req, res, next) : res.status(400).json({ message: 'A valid email is required' }));
router.post('/login', authLimit, validateBody(['email', 'password']), loginUser);
router.post(
  '/change-password',
  rateLimit({ max: 5 }),
  protect,
  validateBody(['currentPassword', 'newPassword', 'confirmPassword']),
  changePassword
);
router.post('/forgot-password', rateLimit({ max: 5 }), validateBody(['email']), forgotPassword);
router.post('/reset-password/:token', rateLimit({ max: 5 }), validateBody(['password']), resetPassword);
router.get('/me', protect, getCurrentUser);
router.patch('/profile', rateLimit({ max: 20 }), protect, validateBody(['name', 'phone', 'savedAddresses', 'preferredPaymentMethod']), updateProfile);
router.post('/logout', logoutUser);

module.exports = router;
