const API = import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? '/api' : 'http://127.0.0.1:5000/api');
  export const SOCKET_URL = new URL(
  API,
  window.location.origin
).origin;
let sessionExpiryNotified = false;

const authExpiryMessages = new Set([
  'Not authorized, token missing',
  'Invalid or expired token',
  'Session expired. Please sign in again.',
  'User account not found',
]);

export async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: 'include',
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const data = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data?.message || `Request failed (${response.status})`);
    error.status = response.status;
    const isExpectedAnonymousCheck = path === '/auth/me' && data?.message === 'Not authorized, token missing';
    if (response.status === 401 && path !== '/auth/login' && !isExpectedAnonymousCheck && authExpiryMessages.has(data?.message) && !sessionExpiryNotified) {
      sessionExpiryNotified = true;
      window.dispatchEvent(new CustomEvent('palash:session-expired'));
    }
    throw error;
  }
  if (path === '/auth/login') sessionExpiryNotified = false;
  return data;
}

export const toApiError = (error) => error instanceof Error ? error.message : 'Something went wrong. Please try again.';
