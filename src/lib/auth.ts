import { createAuthClient } from 'better-auth/react';

export const auth = createAuthClient();

export async function startSignIn(callbackURL: string, errorCallbackURL: string) {
  const response = await fetch('/api/auth/sign-in/social', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider: 'dteske', callbackURL, errorCallbackURL, disableRedirect: true }),
  });
  if (!response.ok) throw new Error('Could not start sign-in. Try again.');
  const { url } = await response.json() as { url: string };
  window.location.assign(url);
}
