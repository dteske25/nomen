// Deliberately independent of the production worker and database.
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return Response.json({ error: 'Sign-in is unavailable on this deployment.' }, { status: 503 });
    }
    return env.ASSETS.fetch(request);
  },
};
