// Application entry point: builds the Nest app, applies security middleware,
// sets up session storage + Passport, then starts the HTTP server.
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { AppModule } from './app.module';
import passport from 'passport';
import session from 'express-session';
import { SESSION_COOKIE_NAME, sessionCookieOptions } from './auth/session-cookie';
import { originProtection, sessionSecret } from './auth/security';
import { MysqlSessionStore } from './auth/mysql-session.store';


/**
 * Boots the backend. The ORDER of `app.use(...)` calls matters: rate limits and
 * origin checks must run before the session/passport middleware and the routes.
 */
async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Every route lives under /api (e.g. /api/tickets).
  app.setGlobalPrefix('api');
  // The only browser origin allowed to call the API (used for CORS + CSRF origin checks).
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:8080';
  // Secret used to sign the session cookie (validated: must be 32+ chars in production).
  const secret = sessionSecret();
  // Only trust X-Forwarded-* headers from the proxies listed in TRUST_PROXY (comma separated).
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY.split(',').map(value => value.trim()));
  // Security headers. HSTS is only sent when cookies are Secure (i.e. HTTPS in production).
  // The API returns JSON only, so the CSP blocks everything (default-src 'none').
  app.use(helmet({
    strictTransportSecurity: sessionCookieOptions().secure ? undefined : false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], sandbox: [] } },
  }));
  // General limit: 240 requests per minute per client on the whole API.
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false }));
  // Stricter limit on the Google login endpoints: 30 requests per 15 minutes.
  app.use('/api/auth/google', rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }));
  // CSRF defence: reject mutating requests whose Origin/Referer is not the frontend.
  app.use(originProtection(frontendUrl));
  // Never let browsers/proxies cache API responses (they contain per-user data).
  app.use('/api', (_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  // Validate + transform every request body against its DTO; unknown fields are stripped.
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // Sessions are stored in MySQL (table helpdesk_sessions) so they survive restarts.
  const store = new MysqlSessionStore();
  await store.initialize();
  app.enableShutdownHooks();
  // Close the session store's DB connection when the HTTP server closes.
  app.getHttpServer().on('close', () => { void store.close(); });

  // Allow the frontend origin to call the API with cookies.
  app.enableCors({
    origin: frontendUrl,
    credentials: true,
  });
  app.use(
    session({
      name: SESSION_COOKIE_NAME,
      secret,
      store,
      resave: false,            // do not re-save sessions that did not change
      saveUninitialized: false, // do not create a session until the user logs in
      cookie: {
        ...sessionCookieOptions(),
        maxAge: 8 * 60 * 60 * 1000, // Absolute session expiry; do not refresh on reads.
      },
    }),
  );

  // Passport reads the logged-in user back from the session on each request (req.user).
  app.use(passport.initialize());
  app.use(passport.session());

  await app.listen(process.env.PORT ?? 3000, process.env.HOST || '0.0.0.0');
}


bootstrap();
