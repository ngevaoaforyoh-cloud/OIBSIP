const { isEmail } = require('../middleware/requestSecurity');
const { createSmtpTransport } = require('./smtpTransport');

const inspectIntegrations = (env = process.env) => {
  const mongo = !env.MONGO_URI ? 'missing' : /^mongodb(?:\+srv)?:\/\//i.test(env.MONGO_URI) ? 'configured' : 'misconfigured';
  let smtp = 'configured';
  if (!env.EMAIL_USER && !env.EMAIL_PASS) smtp = 'missing';
  else if (!env.EMAIL_USER || !env.EMAIL_PASS || !isEmail(env.EMAIL_USER) || !(env.EMAIL_SERVICE || 'gmail').trim()) smtp = 'misconfigured';
  return {
    mongodb: mongo,
    smtp,
  };
};

const logPreflight = (integrations, logger = console) => {
  for (const [name, status] of Object.entries(integrations)) {
    if (status === 'configured') logger.info(`[Preflight] ${name}: ${status}`);
    else logger.warn(`[Preflight] ${name}: ${status}`);
  }
};

const probeIntegrations = async (integrations, env = process.env, logger = console) => {
  if (integrations.smtp === 'configured') {
    let transporter;
    try {
      transporter = await createSmtpTransport(env);
      logger.info('[Preflight] SMTP authentication and connection verified.');
    }
    catch (error) {
      integrations.smtp = 'unavailable';
      logger.warn(`[Preflight] SMTP check failed (${error.code || error.name || 'connection error'}).`);
    }
    finally { transporter?.close(); }
  }
  return integrations;
};

module.exports = { inspectIntegrations, logPreflight, probeIntegrations };
