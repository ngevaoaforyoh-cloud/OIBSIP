const { isEmail } = require('../middleware/requestSecurity');

const inspectIntegrations = (env = process.env) => {
  const mongo = !env.MONGO_URI
    ? 'missing'
    : /^mongodb(?:\+srv)?:\/\//i.test(env.MONGO_URI)
      ? 'configured'
      : 'misconfigured';

  let email = 'configured';

  if (!env.RESEND_API_KEY && !env.EMAIL_FROM) {
    email = 'missing';
  } else if (
    !env.RESEND_API_KEY ||
    !env.EMAIL_FROM ||
    !isEmail(extractSenderEmail(env.EMAIL_FROM))
  ) {
    email = 'misconfigured';
  }

  return {
    mongodb: mongo,
    email,
  };
};

function extractSenderEmail(value) {
  const match = String(value || '').match(/<([^<>]+)>/);
  return (match ? match[1] : value).trim();
}

const logPreflight = (integrations, logger = console) => {
  for (const [name, status] of Object.entries(integrations)) {
    if (status === 'configured') {
      logger.info(`[Preflight] ${name}: ${status}`);
    } else {
      logger.warn(`[Preflight] ${name}: ${status}`);
    }
  }
};

const probeIntegrations = async (integrations, _env = process.env, logger = console) => {
  if (integrations.email === 'configured') {
    logger.info('[Preflight] Resend configuration detected.');
  }

  return integrations;
};

module.exports = {
  inspectIntegrations,
  logPreflight,
  probeIntegrations,
};
