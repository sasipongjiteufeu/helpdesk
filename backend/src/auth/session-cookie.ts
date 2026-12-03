import type { CookieOptions } from 'express';

// Name of the session cookie sent to the browser.
export const SESSION_COOKIE_NAME = '__host.sid';

/**
 * Cookie settings shared by the session middleware and logout (clearCookie must
 * use identical options to actually remove the cookie).
 * - httpOnly: JavaScript in the page cannot read the cookie.
 * - secure: only sent over HTTPS. Defaults to true in production; override with COOKIE_SECURE.
 * - sameSite 'lax': not sent on cross-site POSTs (extra CSRF protection) but works after the Google redirect.
 * Throws if the frontend is served over HTTPS while the cookie is not Secure.
 */
export function sessionCookieOptions(): CookieOptions {
  const secure = process.env.COOKIE_SECURE !== undefined
    ? process.env.COOKIE_SECURE === 'true'
    : process.env.NODE_ENV === 'production';
  if (process.env.FRONTEND_URL?.startsWith('https://') && !secure) {
    throw new Error('HTTPS deployments require COOKIE_SECURE=true');
  }
  return { path: '/', httpOnly: true, secure, sameSite: 'lax' };
}
