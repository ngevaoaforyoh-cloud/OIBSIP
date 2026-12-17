const dnsModule = require('node:dns');
const dns = dnsModule.promises;
const nodemailer = require('nodemailer');

const DEFAULT_DNS_SERVERS = ['8.8.8.8', '8.8.4.4'];

function configureSmtpDns() {
  const configured = (process.env.MONGODB_DNS_SERVERS || '')
    .split(',')
    .map((server) => server.trim())
    .filter(Boolean);

  dnsModule.setServers(
    configured.length ? configured : DEFAULT_DNS_SERVERS
  );
}

const GMAIL_HOST = 'smtp.gmail.com';
const GMAIL_PORT = 465;

async function createSmtpTransport(env = process.env) {
  if (!env.EMAIL_USER || !env.EMAIL_PASS) {
    throw new Error('Email service is not configured');
  }

  configureSmtpDns();

  const service = (env.EMAIL_SERVICE || 'gmail').trim().toLowerCase();
  const auth = { user: env.EMAIL_USER, pass: env.EMAIL_PASS };
  const timeouts = {
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  };

  if (service === 'gmail') {
    const addresses = await dns.resolve4(GMAIL_HOST);
    if (!addresses.length) {
      throw new Error('Gmail SMTP hostname did not resolve');
    }

    let lastError;

    for (const address of addresses) {
      const transporter = nodemailer.createTransport({
        host: address,
        port: GMAIL_PORT,
        secure: true,
        auth,
        tls: {
          servername: GMAIL_HOST,
          rejectUnauthorized: true,
        },
        ...timeouts,
      });

      try {
        await transporter.verify();
        return transporter;
      } catch (error) {
        transporter.close();
        lastError = error;
      }
    }

    throw lastError || new Error('Unable to connect to Gmail SMTP');
  }

  const transporter = nodemailer.createTransport({
    service: env.EMAIL_SERVICE,
    auth,
    ...timeouts,
  });

  await transporter.verify();
  return transporter;
}

module.exports = { createSmtpTransport };