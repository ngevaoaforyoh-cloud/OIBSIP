const sendEmail = async ({ to, subject, html }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Email service is not configured');
    }

    console.warn('[Mail] Brevo not configured; message was not sent.');
    return false;
  }

  const senderMatch = String(from).match(/^(.*?)\s*<([^<>]+)>$/);
  const senderEmail = (senderMatch ? senderMatch[2] : from).trim();
  const senderName = senderMatch ? senderMatch[1].trim() : 'Palash Pizza';

  if (!senderEmail || !senderEmail.includes('@')) {
    throw new Error('Email sender address is invalid');
  }

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: senderName || 'Palash Pizza',
          email: senderEmail,
        },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error('[Mail] Brevo rejected email:', {
        status: response.status,
        message: result.message || 'Unknown provider error',
        code: result.code,
      });
      throw new Error('Email delivery failed');
    }

    console.log('[Mail] Email accepted by Brevo:', result.messageId || 'accepted');
    return true;
  } catch (error) {
    console.error('[Mail] Email sending failed:', error.message);
    throw error;
  }
};

module.exports = sendEmail;
