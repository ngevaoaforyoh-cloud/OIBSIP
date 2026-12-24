const SESSION_COOKIE_NAME = 'palash_chat_access';
const LEGACY_SESSION_COOKIE_NAME = 'pizzaSession';

const sessionCookieOptions = (env = process.env) => {
  const isProduction = env.NODE_ENV === 'production';

  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'none' : 'strict',
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
};

module.exports = {
  sessionCookieOptions,
  SESSION_COOKIE_NAME,
  LEGACY_SESSION_COOKIE_NAME,
};