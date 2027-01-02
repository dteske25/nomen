import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Miniflare } from 'miniflare';

const origin = 'http://localhost:8787';
const issuer = 'https://auth.example.com';
const clientId = 'nomen-local';

function fixtureProvider() {
  const nonces = new Map();
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'EdDSA', use: 'sig' };

  function profile(actor) {
    return { sub: actor, name: actor, email: `${actor}@example.com`, email_verified: true };
  }

  return {
    nonces,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/.well-known/openid-configuration') return Response.json({
        issuer,
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        userinfo_endpoint: issuer + '/userinfo',
        jwks_uri: issuer + '/jwks',
        id_token_signing_alg_values_supported: ['EdDSA'],
        scopes_supported: ['openid', 'profile', 'email'],
      });
      if (path === '/jwks') return Response.json({ keys: [jwk] });
      if (path === '/userinfo') return Response.json(profile(request.headers.get('authorization').slice(7)));
      if (path === '/token') {
        const body = new URLSearchParams(await request.text());
        const actor = body.get('code');
        assert.equal(request.headers.get('authorization'), 'Basic ' + btoa(clientId + ':fixture-secret'));
        assert.ok(body.get('code_verifier'));
        const iat = Math.floor(Date.now() / 1000);
        const claims = { ...profile(actor), iss: issuer, aud: clientId, iat, exp: iat + 300, nonce: nonces.get(actor) };
        const unsigned = [{ alg: 'EdDSA', kid: jwk.kid }, claims]
          .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.');
        const signature = sign(null, Buffer.from(unsigned), privateKey).toString('base64url');
        return Response.json({ access_token: actor, token_type: 'Bearer', id_token: unsigned + '.' + signature });
      }
      return new Response('Unexpected provider request', { status: 404 });
    },
  };
}

test('central sign-in, migration, invitations, and group isolation', async (t) => {
  const out = await mkdtemp(join(tmpdir(), 'nomen-worker-'));
  t.after(() => rm(out, { recursive: true, force: true }));
  const build = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'deploy', '--dry-run', '--outdir', out], {
    encoding: 'utf8',
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
  });
  assert.equal(build.status, 0, build.stderr);

  const provider = fixtureProvider();
  const runtime = new Miniflare({
    modulesRoot: out,
    modules: [{ type: 'ESModule', path: join(out, 'index.js') }],
    compatibilityDate: '2026-01-14',
    compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['DB'],
    bindings: {
      BETTER_AUTH_URL: origin,
      BETTER_AUTH_SECRET: 'fixture-only-at-least-32-characters',
      AUTH_CLIENT_ID: clientId,
      AUTH_CLIENT_SECRET: 'fixture-secret',
      AUTH_ISSUER: issuer,
    },
    outboundService: provider.fetch,
  });
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('DB');

  async function migrate(file) {
    const sql = await readFile(new URL('../drizzle/' + file, import.meta.url), 'utf8');
    const statements = sql.replace(/^--.*$/gm, '').split(';').map((part) => part.trim()).filter(Boolean);
    await db.batch(statements.map((statement) => db.prepare(statement)));
  }

  await migrate('0000_cultured_ink.sql');
  await db.batch([
    db.prepare("INSERT INTO names (id, name, gender, created_at, created_by) VALUES ('legacy', 'Avery', 'neutral', 1, 'Daric')"),
    db.prepare("INSERT INTO votes VALUES ('old-vote', 'Daric', 'legacy', 'like', 1)"),
  ]);
  await migrate('0001_auth.sql');
  await migrate('0002_groups.sql');
  assert.equal((await db.prepare("SELECT name FROM names WHERE id = 'legacy'").first()).name, 'Avery');

  function request(path, { cookie, body, method = body ? 'POST' : 'GET', requestOrigin = origin } = {}) {
    const headers = { Origin: requestOrigin };
    if (cookie) headers.Cookie = cookie;
    if (body) headers['Content-Type'] = 'application/json';
    return runtime.dispatchFetch(origin + path, {
      redirect: 'manual',
      method,
      headers,
      body: body && JSON.stringify(body),
    });
  }

  async function read(response, expected = 200) {
    const body = await response.json();
    assert.equal(response.status, expected, JSON.stringify(body));
    return body;
  }

  async function logIn(actor, preference) {
    const target = origin + '/join#test-invite';
    const start = await request('/api/auth/sign-in/social', { cookie: preference, body: {
      provider: 'dteske', callbackURL: target, disableRedirect: true,
    } });
    const { url } = await read(start);
    const authorization = new URL(url);
    assert.equal(authorization.searchParams.get("prompt"), preference ? "select_account" : null);
    const callback = new URL(authorization.searchParams.get('redirect_uri'));
    assert.equal(callback.href, origin + '/api/auth/callback/dteske');
    assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
    provider.nonces.set(actor, authorization.searchParams.get('nonce'));
    assert.ok(provider.nonces.get(actor));
    callback.searchParams.set('state', authorization.searchParams.get('state'));
    callback.searchParams.set('code', actor);
    const state = start.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
    const completed = await request(callback.pathname + callback.search, { cookie: state });
    assert.equal(completed.status, 302);
    assert.match(completed.headers.get("set-cookie"), /__Host-choose-account=;[^,]*Max-Age=0/i);
    assert.equal(completed.headers.get('location'), target);
    const cookies = completed.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
    const session = await read(await request('/api/auth/get-session', { cookie: cookies }));
    assert.equal(session.user.name, actor);
    return cookies;
  }

  assert.equal((await request('/api/groups')).status, 401);
  const owner = await logIn('owner');
  const partner = await logIn('partner');
  const outsider = await logIn('outsider', '__Host-choose-account=1');
  assert.equal((await request('/api/groups', { cookie: owner, body: { name: 'Invalid' }, requestOrigin: issuer })).status, 403);

  const createGroup = async (cookie, name) => read(await request('/api/groups', { cookie, body: { name } }), 201);
  const first = await createGroup(owner, 'Family');
  const second = await createGroup(owner, 'Friends');
  assert.deepEqual((await read(await request('/api/groups', { cookie: owner }))).map(({ id }) => id), [first.id, second.id]);
  const groupRequest = (group, path, cookie, body) => request(`/api/groups/${group.id}/${path}`, { cookie, body });

  for (const route of ['names', 'votes', 'matches', 'members']) {
    assert.equal((await groupRequest(first, route, outsider)).status, 404);
  }
  assert.deepEqual(await read(await groupRequest(first, 'names', owner)), [{ id: 'legacy', name: 'Avery', gender: 'neutral' }]);
  assert.deepEqual(await read(await groupRequest(first, 'votes', owner)), []);
  assert.deepEqual(await read(await groupRequest(first, 'matches', owner)), []);
  assert.deepEqual(await read(await groupRequest(second, 'names', owner)), [{ id: 'legacy', name: 'Avery', gender: 'neutral' }]);

  const { token } = await read(await groupRequest(first, 'invites', owner, {}), 201);
  const joinGroup = (cookie) => request('/api/invites/accept', { cookie, body: { token } });
  const [accepted, rejected] = await Promise.all([joinGroup(partner), joinGroup(outsider)]);
  const winner = accepted.ok ? partner : outsider;
  const loser = accepted.ok ? outsider : partner;
  assert.deepEqual([accepted.status, rejected.status].sort(), [200, 404]);
  assert.deepEqual(await read(await joinGroup(winner)), { groupId: first.id });
  assert.equal((await groupRequest(first, 'invites', winner, {})).status, 403);
  assert.equal((await groupRequest(first, 'members', loser)).status, 404);

  const like = { nameId: 'legacy', vote: 'like', userName: 'ignored-legacy-identity' };
  assert.equal((await read(await groupRequest(first, 'vote', owner, like), 201)).match, false);
  assert.equal((await read(await groupRequest(first, 'vote', winner, like), 201)).match, true);
  assert.equal((await read(await groupRequest(second, 'vote', owner, like), 201)).match, false);
  assert.deepEqual((await read(await groupRequest(first, 'matches', owner))).map(({ id }) => id), ['legacy']);
  assert.deepEqual(await read(await groupRequest(second, 'matches', owner)), []);
  assert.equal((await groupRequest(second, 'vote', winner, like)).status, 404);

  const custom = await read(await groupRequest(first, 'names', winner, { name: 'Kepler', gender: 'neutral' }), 201);
  const duplicate = await read(await groupRequest(first, 'names', owner, { name: 'kePler', gender: 'neutral' }));
  assert.equal(duplicate.id, custom.id);
  assert.equal((await groupRequest(second, 'vote', owner, { ...like, nameId: custom.id })).status, 404);
  assert.equal((await read(await groupRequest(second, 'names', owner))).some(({ id }) => id === custom.id), false);
  assert.equal((await read(await groupRequest(first, 'votes', winner))).length, 2);
  assert.equal((await groupRequest(first, 'vote', owner, { ...like, vote: 'invalid' })).status, 400);
  await read(await groupRequest(first, 'vote', winner, { ...like, vote: 'maybe' }), 201);
  assert.deepEqual((await read(await groupRequest(first, 'matches', owner))).map(({ id }) => id), [custom.id]);
  assert.deepEqual((await read(await groupRequest(first, 'names', winner))).map(({ id }) => id), ['legacy']);

  const logout = await request('/api/auth/sign-out', { cookie: winner, body: {} });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /__Host-choose-account=1/);
  assert.equal((await groupRequest(first, 'votes', winner)).status, 401);
});
