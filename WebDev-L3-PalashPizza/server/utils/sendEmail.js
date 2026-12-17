const { createSmtpTransport } = require('./smtpTransport');

const sendEmail = async ({ to, subject, html }) => {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    if (process.env.NODE_ENV === 'production') throw new Error('Email service is not configured');
    console.warn('[Mail] Email not configured; message was not sent.');
    return false;
  }

  const transporter = await createSmtpTransport();
  try {
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
      to,
      subject,
      html,
    });
    return true;
  } finally {
    transporter.close();
  }
};

module.exports = sendEmail;
