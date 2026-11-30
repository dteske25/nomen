import { Hono } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { eq, and, ne, or, isNull, desc, asc, exists } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { createAuth, type AuthBindings } from './auth';
import * as schema from './schema';
import { fetchNames, levenshtein } from './utils';

type Bindings = AuthBindings & { ASSETS: Fetcher; GOOGLE_API_KEY?: string };
type Context = {
  Bindings: Bindings;
  Variables: { userId: string; groupId: string; role: 'owner' | 'member' };
};

const app = new Hono<Context>();
const groupPath = '/api/groups/:groupId';
const { groups, members, names, votes, authUsers } = schema;
const nameFields = { id: names.id, name: names.name, gender: names.gender };
const visibleNames = (groupId: string) => or(isNull(names.groupId), eq(names.groupId, groupId));
const validGender = (value: unknown) => value === 'boy' || value === 'girl' || value === 'neutral';
const validVote = (value: unknown) => value === 'like' || value === 'dislike' || value === 'maybe';

async function hashInvite(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

app.use('/api/*', async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
});

app.get('/api/health', (c) => c.json({ status: 'ok' }));

app.on(['GET', 'POST'], '/api/auth/*', (c) => {
  const auth = createAuth(c.env, c.req.raw);
  if (!auth) return c.json({ error: 'Sign-in is unavailable on this deployment.' }, 503);
  return auth.handler(c.req.raw);
});

app.use('/api/*', async (c, next) => {
  const auth = createAuth(c.env, c.req.raw);
  if (!auth) return c.json({ error: 'Sign-in is unavailable on this deployment.' }, 503);
  if (c.req.method !== 'GET' && c.req.header('Origin') !== c.env.BETTER_AUTH_URL) {
    return c.json({ error: 'Invalid request origin.' }, 403);
  }
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: 'Log in to continue.' }, 401);
  c.set('userId', session.user.id);
  await next();
});

app.get('/api/groups', async (c) => {
  const db = drizzle(c.env.DB);
  const result = await db.select({ id: groups.id, name: groups.name, role: members.role })
    .from(members)
    .innerJoin(groups, eq(groups.id, members.groupId))
    .where(eq(members.userId, c.get('userId')))
    .orderBy(asc(groups.name), asc(groups.id));
  return c.json(result);
});

app.post('/api/groups', async (c) => {
  const body = await c.req.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80) return c.json({ error: 'Enter a group name of up to 80 characters.' }, 400);

  const id = crypto.randomUUID();
  const db = drizzle(c.env.DB);
  await db.batch([
    db.insert(groups).values({ id, name }),
    db.insert(members).values({ groupId: id, userId: c.get('userId'), role: 'owner' }),
  ]);
  return c.json({ id, name, role: 'owner' }, 201);
});

app.post('/api/invites/accept', async (c) => {
  const body = await c.req.json().catch(() => null);
  if (typeof body?.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) {
    return c.json({ error: 'This invitation is invalid.' }, 400);
  }

  const userId = c.get('userId');
  const tokenHash = await hashInvite(body.token);
  const now = Date.now();
  const db = c.env.DB;
  const [, , result] = await db.batch<{ groupId: string }>([
    db.prepare(`
      UPDATE group_invites SET used_by = ?
      WHERE token_hash = ? AND used_by IS NULL AND expires_at > ?
        AND NOT EXISTS (
          SELECT 1 FROM group_members WHERE group_id = group_invites.group_id AND user_id = ?
        )
    `).bind(userId, tokenHash, now, userId),
    db.prepare(`
      INSERT INTO group_members (group_id, user_id, role)
      SELECT group_id, ?, 'member' FROM group_invites
      WHERE token_hash = ? AND used_by = ?
      ON CONFLICT (group_id, user_id) DO NOTHING
    `).bind(userId, tokenHash, userId),
    db.prepare(`
      SELECT group_id AS groupId FROM group_invites
      WHERE token_hash = ? AND (used_by = ? OR (used_by IS NULL AND expires_at > ?
        AND EXISTS (SELECT 1 FROM group_members WHERE group_id = group_invites.group_id AND user_id = ?)))
    `).bind(tokenHash, userId, now, userId),
  ]);

  const invite = result.results[0];
  if (!invite) return c.json({ error: 'This invitation has expired or already been used.' }, 404);
  return c.json(invite);
});

app.use(`${groupPath}/*`, async (c, next) => {
  const db = drizzle(c.env.DB);
  const groupId = c.req.param('groupId');
  if (!groupId) return c.json({ error: 'Group not found.' }, 404);
  const member = await db.select({ role: members.role }).from(members)
    .where(and(eq(members.groupId, groupId), eq(members.userId, c.get('userId'))))
    .get();
  if (!member) return c.json({ error: 'Group not found.' }, 404);

  c.set('groupId', groupId);
  c.set('role', member.role);
  await next();
});

app.get(`${groupPath}/members`, async (c) => {
  const db = drizzle(c.env.DB);
  const result = await db.select({ id: authUsers.id, name: authUsers.name, role: members.role })
    .from(members).innerJoin(authUsers, eq(members.userId, authUsers.id))
    .where(eq(members.groupId, c.get('groupId')))
    .orderBy(asc(authUsers.name), asc(authUsers.id));
  return c.json(result);
});

app.post(`${groupPath}/invites`, async (c) => {
  if (c.get('role') !== 'owner') return c.json({ error: 'Only the group owner can invite people.' }, 403);

  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
  await c.env.DB.prepare('INSERT INTO group_invites (token_hash, group_id, expires_at) VALUES (?, ?, ?)')
    .bind(await hashInvite(token), c.get('groupId'), expiresAt).run();
  return c.json({ token }, 201);
});

app.get(`${groupPath}/names`, async (c) => {
  const db = drizzle(c.env.DB);
  const { groupId, userId } = c.var;
  const myVote = and(eq(names.id, votes.nameId), eq(votes.groupId, groupId), eq(votes.userId, userId));

  const unvoted = await db.select(nameFields).from(names)
    .leftJoin(votes, myVote)
    .where(and(visibleNames(groupId), isNull(votes.nameId)));
  if (unvoted.length) return c.json(unvoted);

  const maybe = await db.select(nameFields).from(names)
    .innerJoin(votes, myVote)
    .where(and(visibleNames(groupId), eq(votes.vote, 'maybe')))
    .orderBy(asc(votes.createdAt));
  return c.json(maybe);
});

app.post(`${groupPath}/names`, async (c) => {
  const body = await c.req.json().catch(() => null);
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 100 || !validGender(body?.gender)) {
    return c.json({ error: 'Enter a name of up to 100 characters and select a gender.' }, 400);
  }

  const { groupId, userId } = c.var;
  const db = c.env.DB;
  const id = crypto.randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const existingName = 'SELECT id, name FROM names WHERE (group_id = ? OR group_id IS NULL) AND lower(name) = lower(?) ORDER BY group_id, id LIMIT 1';
  const [insert, , result] = await db.batch<{ id: string; name: string }>([
    db.prepare(`
      INSERT INTO names (id, name, gender, created_at, created_by, group_id)
      SELECT ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (${existingName})
    `).bind(id, name, body.gender, now, userId, groupId, groupId, name),
    db.prepare(`
      INSERT INTO group_votes (group_id, user_id, name_id, vote, created_at)
      SELECT ?, ?, candidate.id, 'like', ? FROM (${existingName}) AS candidate WHERE true
      ON CONFLICT (group_id, user_id, name_id) DO NOTHING
    `).bind(groupId, userId, now, groupId, name),
    db.prepare(existingName).bind(groupId, name),
  ]);

  const created = insert.meta.changes > 0;
  return c.json({ ...result.results[0], status: created ? 'created' : 'merged' }, created ? 201 : 200);
});

app.get(`${groupPath}/votes`, async (c) => {
  const db = drizzle(c.env.DB);
  const { groupId, userId } = c.var;
  const result = await db.select({
    nameId: votes.nameId,
    vote: votes.vote,
    createdAt: votes.createdAt,
    name: names.name,
    gender: names.gender,
  }).from(votes)
    .innerJoin(names, eq(votes.nameId, names.id))
    .where(and(eq(votes.groupId, groupId), eq(votes.userId, userId), visibleNames(groupId)))
    .orderBy(desc(votes.createdAt));
  return c.json(result);
});

app.post(`${groupPath}/vote`, async (c) => {
  const body = await c.req.json().catch(() => null);
  const nameId = body?.nameId;
  const vote = body?.vote;
  if (typeof nameId !== 'string' || !nameId || !validVote(vote)) {
    return c.json({ error: 'A name and a valid vote are required.' }, 400);
  }

  const db = drizzle(c.env.DB);
  const { groupId, userId } = c.var;
  const name = await db.select({ id: names.id }).from(names)
    .where(and(eq(names.id, nameId), visibleNames(groupId))).get();
  if (!name) return c.json({ error: 'Name not found.' }, 404);

  const createdAt = new Date();
  await db.insert(votes).values({ groupId, userId, nameId, vote, createdAt })
    .onConflictDoUpdate({ target: [votes.groupId, votes.userId, votes.nameId], set: { vote, createdAt } });

  const match = vote === 'like' && Boolean(await db.select({ nameId: votes.nameId }).from(votes)
    .where(and(eq(votes.groupId, groupId), eq(votes.nameId, nameId), ne(votes.userId, userId),
      eq(votes.vote, 'like'))).get());
  return c.json({ status: 'voted', match }, 201);
});

app.get(`${groupPath}/matches`, async (c) => {
  const db = drizzle(c.env.DB);
  const { groupId, userId } = c.var;
  const otherVote = alias(votes, 'other_vote');
  const result = await db.select({ ...nameFields, createdBy: authUsers.name }).from(votes)
    .innerJoin(names, eq(names.id, votes.nameId))
    .leftJoin(authUsers, and(eq(names.groupId, groupId), eq(authUsers.id, names.createdBy)))
    .where(and(eq(votes.groupId, groupId), eq(votes.userId, userId),
      eq(votes.vote, 'like'), visibleNames(groupId),
      exists(db.select({ nameId: otherVote.nameId }).from(otherVote).where(and(
        eq(otherVote.groupId, votes.groupId), eq(otherVote.nameId, votes.nameId),
        ne(otherVote.userId, userId), eq(otherVote.vote, 'like'),
      )))));
  return c.json(result);
});

app.post(`${groupPath}/ai/:kind`, async (c) => {
  const kind = c.req.param('kind');
  if (kind !== 'alternatives' && kind !== 'similar-vibes') return c.json({ error: 'Unknown suggestion type.' }, 404);
  const body = await c.req.json().catch(() => null);
  if (typeof body?.name !== 'string' || !body.name.trim() || body.name.length > 100 || !validGender(body?.gender)) {
    return c.json({ error: 'A name and gender are required.' }, 400);
  }

  const apiKey = c.env.GOOGLE_API_KEY;
  if (!apiKey) return c.json({ error: 'AI suggestions are unavailable.' }, 503);
  const { generateAlternatives, generateSimilarVibes } = await import('./ai');
  const generate = kind === 'alternatives' ? generateAlternatives : generateSimilarVibes;
  return c.json({ alternatives: await generate(body.name, body.gender, apiKey) });
});

app.post(`${groupPath}/seed`, async (c) => {
  const db = drizzle(c.env.DB);
  const groupId = c.get('groupId');
  const currentNames = await db.select({ name: names.name }).from(names).where(visibleNames(groupId));
  const candidates = await fetchNames(150);
  const known = currentNames.map(({ name }) => name.toLowerCase());
  const added: string[] = [];
  const inserts = [];

  for (const candidate of candidates) {
    if (inserts.length === 50) break;
    const name = candidate.name.trim();
    if (!name || known.some((existing) => levenshtein(existing, name.toLowerCase()) < 2)) continue;

    known.push(name.toLowerCase());
    added.push(name);
    inserts.push(c.env.DB.prepare(`
      INSERT INTO names (id, name, gender, created_at, group_id)
      SELECT ?, ?, ?, ?, ? WHERE NOT EXISTS (
        SELECT 1 FROM names WHERE (group_id IS NULL OR group_id = ?) AND lower(name) = lower(?)
      )
    `).bind(crypto.randomUUID(), name,
      candidate.gender === 'male' ? 'boy' : candidate.gender === 'female' ? 'girl' : 'neutral',
      Math.floor(Date.now() / 1000), groupId, groupId, name));
  }

  const results = inserts.length ? await c.env.DB.batch(inserts) : [];
  const addedNames = added.filter((_, index) => results[index].meta.changes > 0);
  return c.json({ added: addedNames.length, names: addedNames });
});

app.all('/api/*', (c) => c.json({ error: 'Endpoint not found.' }, 404));
app.get('/*', (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((error, c) => {
  console.error('Nomen request failed', c.req.method, c.req.routePath, error);
  return c.json({ error: 'Something went wrong. Try again.' }, 500);
});

export default app;
