import { createAuthMiddleware } from 'better-auth/api';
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
    hooks: { after: afterAuth },
    database: env.DB,
    baseURL: BETTER_AUTH_URL,
    secret: BETTER_AUTH_SECRET,
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] } },
    rateLimit: { enabled: true, storage: 'database' },
    plugins: needsProvider ? [genericOAuth({
      config: [{
        providerId: 'dteske',
        prompt: wantsChoice(request) ? 'select_account' : undefined,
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

// A host-only preference, never an identity or an authorization credential.
const choiceCookie = '__Host-choose-account';

function wantsChoice(request: Request) {
  return request.headers.get('cookie')?.split(/;\s*/).includes(choiceCookie + '=1') ?? false;
}

const afterAuth = createAuthMiddleware(async (ctx) => {
  const result = ctx.context.returned;
  const logout = ctx.path === '/sign-out' && typeof result === 'object' && result !== null && 'success' in result && result.success === true;
  const signedIn = ctx.context.newSession && ctx.path.startsWith('/callback/');
  if (logout || signedIn) {
    ctx.setCookie(choiceCookie, logout ? '1' : '', {
      httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: logout ? 2592000 : 0,
    });
  }
});
