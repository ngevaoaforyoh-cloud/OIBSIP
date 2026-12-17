const windows = new Map();

const rateLimit = ({ windowMs = 15 * 60 * 1000, max = 10 } = {}) => (req, res, next) => {
  const now = Date.now();
  const key = `${req.baseUrl}${req.path}:${req.ip || req.socket.remoteAddress}`;
  let entry = windows.get(key);
  if (!entry || entry.resetAt <= now) entry = { count: 0, resetAt: now + windowMs };
  entry.count += 1;
  windows.set(key, entry);
  if (windows.size > 10000) for (const [candidate, value] of windows) if (value.resetAt <= now) windows.delete(candidate);
  res.set('RateLimit-Limit', String(max));
  res.set('RateLimit-Remaining', String(Math.max(0, max - entry.count)));
  res.set('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));
  if (entry.count > max) return res.status(429).json({ message: 'Too many attempts. Please try again later.' });
  next();
};

const validateBody = (allowedFields) => (req, res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ message: 'Request body must be a JSON object' });
  if (Object.keys(body).some((field) => !allowedFields.includes(field))) return res.status(400).json({ message: 'Request contains unsupported fields' });
  next();
};

const isEmail = (value) => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

module.exports = { rateLimit, validateBody, isEmail };
