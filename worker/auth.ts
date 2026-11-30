import { betterAuth } from 'better-auth';
import { genericOAuth } from 'better-auth/plugins';

export type AuthBindings = {
  DB: D1Database;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET?: string;
  AUTH_CLIENT_ID?: string;
  AUTH_CLIENT_SECRET?: string;
  AUTH_ISSUER?: string;
};

export function createAuth(env: AuthBindings, request: Request) {
  const { BETTER_AUTH_URL, BETTER_AUTH_SECRET, AUTH_CLIENT_ID, AUTH_CLIENT_SECRET } = env;
  const { origin, pathname } = new URL(request.url);
  if (origin !== BETTER_AUTH_URL || !BETTER_AUTH_SECRET || !AUTH_CLIENT_ID || !AUTH_CLIENT_SECRET) return null;

  const needsProvider = pathname === '/api/auth/sign-in/social' || pathname === '/api/auth/callback/dteske';
  return betterAuth({
    database: env.DB,
    baseURL: BETTER_AUTH_URL,
    secret: BETTER_AUTH_SECRET,
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    rateLimit: { enabled: true, storage: 'database' },
    plugins: needsProvider ? [genericOAuth({
      config: [{
        providerId: 'dteske',
        discoveryUrl: `${env.AUTH_ISSUER ?? 'https://auth.dteske.dev/api/auth'}/.well-known/openid-configuration`,
        requireIdTokenVerification: true,
        clientId: AUTH_CLIENT_ID,
        clientSecret: AUTH_CLIENT_SECRET,
        authentication: 'basic',
        disableProviderLogout: true,
        pkce: true,
        scopes: ['openid', 'profile', 'email'],
      }],
    })] : [],
  });
}
