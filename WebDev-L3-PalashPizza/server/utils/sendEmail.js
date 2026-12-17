const { Resend } = require('resend');

const sendEmail = async ({ to, subject, html }) => {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Email service is not configured');
    }

    console.warn('[Mail] Resend not configured; message was not sent.');
    return false;
  }

  const resend = new Resend(apiKey);

  try {
    const { data, error } = await resend.emails.send({
      from,
      to,
      subject,
      html,
    });

    if (error) {
      console.error('[Mail] Resend rejected email:', error.message);
      throw new Error('Email delivery failed');
    }

    console.log('[Mail] Email accepted by Resend:', data.id);

    return true;
  } catch (error) {
    console.error('[Mail] Email sending failed:', error.message);
    throw error;
  }
};

module.exports = sendEmail;
