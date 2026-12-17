const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const SecurityLog = require('../models/SecurityLog');
const sendEmail = require('../utils/sendEmail');
const { isEmail } = require('../middleware/requestSecurity');
const { sessionCookieOptions, SESSION_COOKIE_NAME, LEGACY_SESSION_COOKIE_NAME } = require('../utils/sessionCookie');
const { validateProfile } = require('../utils/profileValidation');

const signToken = (user) => jwt.sign({ id: user._id, sv: user.sessionVersion || 0 }, process.env.JWT_SECRET, { expiresIn: '7d' });
const setSessionCookie = (res, user) => {
  const options = sessionCookieOptions();
  res.clearCookie(LEGACY_SESSION_COOKIE_NAME, options);
  return res.cookie(SESSION_COOKIE_NAME, signToken(user), options);
};

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const registerUser = async (req, res, next) => {
  let registrationStage = 'validate request';
  try {
    const { name, email, password } = req.body;
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80 || !isEmail(email) || typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: 'Provide a name (max 80 chars), valid email, and password (8 to 128 chars)' });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    registrationStage = 'check existing account';
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return res.status(409).json({ message: 'Email is already registered' });
    }

    registrationStage = 'hash password';
    const hashedPassword = await bcrypt.hash(password, 12);
    const rawVerifyToken = crypto.randomBytes(32).toString('hex');

    registrationStage = 'create customer account';
    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: 'user',
      verificationToken: hashToken(rawVerifyToken),
      verificationTokenExpires: Date.now() + 24 * 60 * 60 * 1000,
    });

    registrationStage = 'prepare verification email';
    const verifyUrl = `${process.env.CLIENT_URL || 'http://localhost:5173'}/verify-email/${rawVerifyToken}`;
    let emailSent = false;
    try {
      emailSent = await sendEmail({
        to: user.email,
        subject: 'Palash Pizza â€” Verify Your Pizza Delivery Account',
        html: `<p>Hi ${escapeHtml(user.name)},</p><p>Please verify your email by clicking <a href="${verifyUrl}">this verification link</a>.</p>`,
      });
    } catch (error) {
      const failureCode = typeof error.code === 'string' && /^[A-Z0-9_]{1,40}$/.test(error.code) ? error.code : 'delivery error';
      console.warn('[Registration email] Delivery failed:', failureCode);
    }

    res.status(201).json({
      message: emailSent ? 'Registration successful. Check your email to verify your account.' : 'Your account was created, but the verification email could not be sent. Request a new link when email delivery is available.',
      userId: user._id,
    });
  } catch (error) {
    const errorCode = typeof error.code === 'number' || typeof error.code === 'string' ? String(error.code).slice(0, 32) : 'none';
    console.error(`[Registration] Failed during ${registrationStage}: ${error.name || 'Error'} (code ${errorCode})`);
    next(error);
  }
};

const verifyEmail = async (req, res, next) => {
  try {
    const { token } = req.body;

    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).json({ message: 'Invalid verification token' });
    }

    const hashedToken = hashToken(token);

    const user = await User.findOneAndUpdate(
      {
        verificationToken: hashedToken,
        verificationTokenExpires: { $gt: Date.now() },
        isVerified: false
      },
      {
        $set: { isVerified: true },
        $unset: { verificationToken: 1, verificationTokenExpires: 1 }
      },
      { new: true }
    );

    if (!user) {
      return res.status(400).json({
        message: 'This verification link is invalid, expired, or already used. Request a new link.'
      });
    }

    return res.status(200).json({
      message: 'Email verified successfully. You can now log in.'
    });
  } catch (error) {
    next(error);
  }
};

const loginUser = async (req, res, next) => {
  const logLoginEvent = async (userId, event, outcome, details = '') => {
    try {
      await SecurityLog.create({
        userId: userId || null,
        event,
        outcome,
        ipAddress: req.ip || 'Unknown',
        userAgent: req.get?.('user-agent') || req.headers?.['user-agent'] || 'Unknown',
        details
      });
    } catch (logError) {
      console.error(
        '[SecurityLog] Failed to record login event:',
        logError.message
      );
    }
  };

  try {
    const { email, password } = req.body;

    if (
      !isEmail(email) ||
      typeof password !== 'string' ||
      password.length > 128
    ) {
      return res.status(400).json({
        message: 'Email and password are required'
      });
    }

    const normalizedEmail = String(email).toLowerCase().trim();

    const user = await User.findOne({ email: normalizedEmail })
      .select('+password +sessionVersion');

    // Account does not exist
    if (!user) {
      await logLoginEvent(
        null,
        'LOGIN_FAILED',
        'FAILURE',
        'Login attempted with an unregistered email address.'
      );

      return res.status(401).json({
        message: 'Invalid credentials'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password);

    // Incorrect password
    if (!isMatch) {
      await logLoginEvent(
        user._id,
        'LOGIN_FAILED',
        'FAILURE',
        'Incorrect password.'
      );

      return res.status(401).json({
        message: 'Invalid credentials'
      });
    }

    // Email not verified
    if (!user.isVerified) {
      await logLoginEvent(
        user._id,
        'LOGIN_FAILED',
        'FAILURE',
        'Login blocked because email is not verified.'
      );

      return res.status(403).json({
        message: 'Please verify your email before logging in'
      });
    }

    // Successful login
    setSessionCookie(res, user);

    await logLoginEvent(
      user._id,
      'LOGIN_SUCCESS',
      'SUCCESS',
      'User logged in successfully.'
    );

    return res.status(200).json({
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone || '',
        savedAddresses: user.savedAddresses || [],
        preferredPaymentMethod:
          user.preferredPaymentMethod || 'cash_on_delivery'
      }
    });

  } catch (error) {
    next(error);
  }
};const changePassword = async (req, res, next) => {
  const logSecurityEvent = async (userId, event, outcome, details = '') => {
    try {
      await SecurityLog.create({
        userId,
        event,
        outcome,
        ipAddress: req.ip || 'Unknown',
        userAgent: req.get?.('user-agent') || req.headers?.['user-agent'] || 'Unknown',
        details
      });
    } catch (logError) {
      console.error('[SecurityLog] Failed to record event:', logError.message);
    }
  };

  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      typeof confirmPassword !== 'string'
    ) {
      return res.status(400).json({
        message: 'All password fields are required.'
      });
    }

    if (currentPassword.length > 128) {
      return res.status(400).json({
        message: 'Current password is invalid.'
      });
    }

    if (newPassword.length < 12 || newPassword.length > 128) {
      return res.status(400).json({
        message: 'New password must be between 12 and 128 characters.'
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        message: 'New passwords do not match.'
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        message: 'Your new password must be different from your current password.'
      });
    }

    const user = await User.findById(req.user._id)
      .select('+password +sessionVersion');

    if (!user) {
      return res.status(404).json({
        message: 'Account not found.'
      });
    }

    const isMatch = await bcrypt.compare(
      currentPassword,
      user.password
    );

    if (!isMatch) {
      await logSecurityEvent(
        user._id,
        'PASSWORD_CHANGE_FAILED',
        'FAILURE',
        'Incorrect current password.'
      );

      return res.status(401).json({
        message: 'Your current password is incorrect.'
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        password: user.password,
        sessionVersion: user.sessionVersion
      },
      {
        $set: { password: passwordHash },
        $inc: { sessionVersion: 1 }
      },
      { new: true }
    );

    if (!updatedUser) {
      await logSecurityEvent(
        user._id,
        'PASSWORD_CHANGE_FAILED',
        'FAILURE',
        'Account changed during password update.'
      );

      return res.status(409).json({
        message: 'Your account changed during this request. Please try again.'
      });
    }

    await logSecurityEvent(
      user._id,
      'PASSWORD_CHANGE_SUCCESS',
      'SUCCESS',
      'Password changed successfully.'
    );

    return res.status(200).json({
      message: 'Password changed successfully. Please sign in again.'
    });

  } catch (error) {
    next(error);
  }
};
const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!isEmail(email)) {
      return res.status(400).json({ message: 'Email is required' });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(200).json({ message: 'If that account exists, a reset link has been sent.' });
    }

    const rawResetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = hashToken(rawResetToken);
    user.resetPasswordExpires = Date.now() + 15 * 60 * 1000;
    await user.save();

    const resetUrl = `${process.env.CLIENT_URL}/reset-password/${rawResetToken}`;
    try { await sendEmail({
      to: user.email,
      subject: 'Palash Pizza â€” Password Reset Request',
      html: `<p>Reset your password within 15 minutes: <a href="${resetUrl}">${resetUrl}</a></p>`,
    }); } catch (error) { console.warn('[Password reset email] Delivery failed:', error.message); }

    res.status(200).json({ message: 'If that account exists, a reset link has been sent.' });
  } catch (error) {
    next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const { password } = req.body;
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: 'New password must be at least 8 characters' });
    }

    const hashedToken = hashToken(req.params.token);
    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.findOneAndUpdate({ resetPasswordToken: hashedToken, resetPasswordExpires: { $gt: Date.now() } }, { $set: { password: passwordHash }, $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 }, $inc: { sessionVersion: 1 } }, { new: true });
    if (!user) return res.status(400).json({ message: 'Reset token is invalid or has expired' });

    res.status(200).json({ message: 'Password updated successfully.' });
  } catch (error) {
    next(error);
  }
};

const resendVerification = async (req, res, next) => {
  try {
    const email = String(req.body.email).trim().toLowerCase();
    const user = await User.findOne({ email });
    if (!user || user.isVerified) return res.status(200).json({ message: 'If that account needs verification, a new email has been sent.' });
    const rawToken = crypto.randomBytes(32).toString('hex');
    user.verificationToken = hashToken(rawToken);
    user.verificationTokenExpires = Date.now() + 24 * 60 * 60 * 1000;
    await user.save();
    try { await sendEmail({ to: user.email, subject: 'Palash Pizza â€” Verify Your Pizza Delivery Account', html: `<p>Welcome to Palash Pizza. Please verify your account: <a href="${process.env.CLIENT_URL}/verify-email/${rawToken}">verify email</a></p>` }); }
    catch (error) { console.warn('[Verification email] Delivery failed:', error.message); }
    res.json({ message: 'If that account needs verification, a new email has been sent.' });
  } catch (error) { next(error); }
};

const serializeUser = (user) => ({ id: user._id, name: user.name, email: user.email, role: user.role, phone: user.phone || '', savedAddresses: user.savedAddresses || [], preferredPaymentMethod: user.preferredPaymentMethod || 'cash_on_delivery' });
const getCurrentUser = (req, res) => res.json({ user: serializeUser(req.user) });
const updateProfile = async (req, res, next) => {
  try {
    Object.assign(req.user, validateProfile(req.body));
    await req.user.save();
    res.json({ user: serializeUser(req.user), message: 'Your profile has been updated.' });
  } catch (error) { next(error); }
};
const logoutUser = (req, res) => {
  const options = sessionCookieOptions();
  res.clearCookie(SESSION_COOKIE_NAME, options);
  res.clearCookie(LEGACY_SESSION_COOKIE_NAME, options);
  return res.json({ message: 'Signed out' });
};

module.exports = {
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
};
