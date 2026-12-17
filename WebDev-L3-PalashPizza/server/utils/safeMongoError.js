function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function safeMongoErrorMessage(error, env = process.env) {
  let message = typeof error?.message === 'string' ? error.message : 'Unknown MongoDB connection error';

  const secrets = Object.entries(env)
    .filter(([key, value]) => value && (key === 'MONGO_URI' || /PASS|SECRET|TOKEN|KEY/i.test(key)))
    .map(([, value]) => value)
    .sort((a, b) => b.length - a.length);
  for (const secret of secrets) {
    message = message.replace(new RegExp(escapeRegExp(secret), 'g'), '[redacted]');
  }
  message = message
    .replace(/mongodb(?:\+srv)?:\/\/[^\s'"<>]+/gi, '[MongoDB URI redacted]')
    .replace(/\b(password|passwd|pwd)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]');

  return message.replace(/[\r\n\t]+/g, ' ').slice(0, 400);
}

module.exports = safeMongoErrorMessage;
