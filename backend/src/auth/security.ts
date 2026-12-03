import type { Request, Response, NextFunction } from 'express';
import { randomBytes } from 'crypto';

/**
 * Returns the secret used to sign session cookies.
 * - Uses SESSION_SECRET when it is at least 32 characters.
 * - In production a missing/short secret is a fatal error (the app refuses to start).
 * - In development a random secret is generated, so sessions reset on every restart.
 */
export function sessionSecret() {
  // Value from the environment (may be undefined or too short).
  const configured = process.env.SESSION_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must contain at least 32 random characters');
  }
  return randomBytes(48).toString('hex');
}

/**
 * Express middleware factory (CSRF defence).
 * Safe methods (GET/HEAD/OPTIONS) always pass. Any other method must carry an
 * Origin (or, as a fallback, Referer) header equal to the frontend's origin,
 * otherwise the request is rejected with 403.
 * Browser mutations must originate from the configured application. CORS alone is insufficient.
 */
export function originProtection(frontendUrl: string) {
  // Normalised "scheme://host:port" of the frontend, e.g. "http://localhost:8080".
  const allowed = new URL(frontendUrl).origin;
  return (req: Request, res: Response, next: NextFunction) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    // Origin the request claims to come from; falls back to the Referer's origin.
    let origin = req.get('origin');
    if (!origin && req.get('referer')) {
      try { origin = new URL(req.get('referer')!).origin; } catch { /* Reject below. */ }
    }
    if (origin !== allowed) return res.status(403).json({ message: 'Untrusted request origin' });
    return next();
  };
}
