import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, VerifyCallback } from 'passport-google-oauth20';
import { UserService } from 'src/user/user.service';

/**
 * Google OAuth 2.0 login strategy ('google').
 * `state` + `pkce` protect the OAuth flow against CSRF and code interception.
 */
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  // UserService is used to find/create the local user for a Google account.
  constructor(private users: UserService) {
    super({
      clientID: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      callbackURL: process.env.GOOGLE_CALLBACK_URL!, // where Google sends the user back
      scope: ['email', 'profile'],                   // data we ask Google for
      state: true,                                   // random value tied to the session (CSRF protection)
      pkce: true,                                    // proof-of-key (S256) for the code exchange
    });

    console.log(
      'GOOGLE_CLIENT_ID',
      (process.env.GOOGLE_CLIENT_ID || '').slice(0, 8),
    );
    console.log('GOOGLE_CALLBACK_URL', process.env.GOOGLE_CALLBACK_URL);
  }

  /**
   * Called by Passport after Google confirms the login. Finds or creates the
   * matching user and passes it on as req.user. If the e-mail domain is not
   * allowed (401), it passes a marker object `{ unauthorized: true }` so the
   * controller can redirect to /forbidden instead of failing with an error.
   */
  async validate(
    accessToken: string,
    refreshToken: string,
    profile: any,
    done: VerifyCallback,
  ) {
    // Primary e-mail address of the Google account.
    const email = profile.emails?.[0]?.value;
    // Google's stable unique id for the account.
    const providerId = profile?.id;
    // Display name (falls back to given/family name, or null).
    const name: string | null =
      profile.displayName ??
      profile.name?.givenName ??
      profile.name?.familyName ??
      null;
    // Profile picture URL, if any.
    const avatarUrl: string | null = profile.photos?.[0]?.value ?? null;

    try {
      const user = await this.users.findOrCreateGoogleUser(
        email,
        providerId,
        name,
        avatarUrl,
      );

      // Return the full user so downstream handlers already have name/roles
      done(null, user);
    } catch (e: any) {
      // Domain check or other expected errors -> mark unauthorized for controller redirect
      if (e?.status === 401 || e?.name === 'UnauthorizedException') {
        return done(null, {
          unauthorized: true,
          reason: 'unauthorized_domain',
          email,
        } as any);
      }
      return done(e);
    }
  }
}
