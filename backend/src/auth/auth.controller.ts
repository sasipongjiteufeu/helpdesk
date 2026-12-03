import { Controller, Get, Post, Header, Req, Res, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { UserService } from 'src/user/user.service';
import { GoogleLoginGuard } from './google-login.guard';
import { SESSION_COOKIE_NAME, sessionCookieOptions } from './session-cookie';

/** Login/logout and "who am I" routes, all under /api/auth. */
@Controller('auth')
export class AuthController {
  constructor(private readonly user: UserService) {}

  // GET /auth/google  -> start OAuth
  // The guard redirects the browser to Google; the method body is never reached.
  @Get('google')
  @UseGuards(GoogleLoginGuard)
  googleAuth() {}

  /**
   * GET /auth/me: returns the current user (id, email, name, avatar, roles) or
   * `{ authenticated: false }` when not logged in. The frontend calls this to
   * decide what to show and where to redirect.
   */
  @Get('me')
  @Header('Cache-Control', 'no-store')
  getMe(@Req() req: any) {
    if (!req.user) {
      return { authenticated: false };
    }

    // Only the safe fields are returned (never provider ids or internal columns).
    const { id, email, roles, name, avatarUrl } = req.user;

    return {
      authenticated: true,
      id,
      email,
      name: name ?? null,
      avatarUrl: avatarUrl ?? null,
      roles,
    };
  }

  /**
   * GET /api/auth/google/redirect: callback Google sends the browser back to.
   * Creates the login session, then redirects to the frontend:
   *  - /forbidden?reason=...   unauthorized domain, missing profile, or no role
   *  - /choose-role            user has more than one role
   *  - /admin | /agent | /user user has exactly one role
   */
  @Get('google/redirect')
  @UseGuards(AuthGuard('google'))
  async googleRedirect(@Req() req, @Res() res) {
    try {
      // Result of GoogleStrategy.validate(): a User, or { unauthorized: true }.
      const user = req.user;
      if (user?.unauthorized) {
        return res.redirect(
          `${process.env.FRONTEND_URL}/forbidden?reason=unauthorized`,
        );
      }
      const { email, providerId } = user ?? {};

      if (!email || !providerId) {
        return res.redirect(
          `${process.env.FRONTEND_URL}/forbidden?reason=missing_profile`,
        );
      }

      // Persisted in strategy already; just ensure session is set
      await new Promise<void>((resolve, reject) =>
        req.logIn(user, (err) => (err ? reject(err) : resolve())),
      );

      // Landing page for each role when the user has only one.
      const roleToPath = {
        ADMIN: '/admin',
        AGENT: '/agent',
        USER: '/user',
      } as const;

      // Role names of this user, e.g. ['USER', 'AGENT'].
      const names =(user.roles || []).map((r) => r.name).filter(Boolean);

      if (names.length === 0) {
        return res.redirect(
          `${process.env.FRONTEND_URL}/forbidden?reason=no-role`,
        );
      }

      // if multiple roles => let user choose
      if (names.length > 1) {
        return res.redirect(`${process.env.FRONTEND_URL}/choose-role`);
      }

      // single role => straight redirect
      // The user's single role and its landing path (defaults to /user).
      const only = names[0] as keyof typeof roleToPath;
      const path = roleToPath[only] ?? '/user';
      return res.redirect(`${process.env.FRONTEND_URL}${path}`);
    } catch (e) {
      return res.redirect(
        `${process.env.FRONTEND_URL}/forbidden?reason=unauthorized`,
      );
    }
  }

  /**
   * POST /auth/logout: ends the Passport login, destroys the stored session and
   * clears the cookie. POST (not GET) so other sites cannot log the user out.
   */
  @Post('logout')
  @Header('Cache-Control', 'no-store')
  logout(@Req() req, @Res() res) {
    req.logout((err) => {
      if (err) {
        return res.status(500).json({ error: 'ไม่สามารถออกจากระบบได้ กรุณาลองใหม่' });
      }

      req.session.destroy((destroyError) => {
        res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());

        if (destroyError) {
          return res.status(500).json({ error: 'ไม่สามารถล้างเซสชันได้ กรุณาลองใหม่' });
        }

        return res.json({ message: 'ออกจากระบบสำเร็จ' });
      });
    });
  }
}
