# Deploy Nomen

Nomen runs on a Cloudflare Worker with static assets and the `nomen-db` D1 database. Production is [nomen.dteske.dev](https://nomen.dteske.dev). Use Node.js 24 and install dependencies with `npm ci`.

## Central sign-in

Register Nomen as a confidential OpenID Connect client in [the central auth service](https://github.com/dteske25/auth.dteske.dev#register-an-app). Run the service's registration script with `--id nomen --name Nomen --origin https://nomen.dteske.dev`. Apply its generated SQL to the central auth database. The exact redirect URI is `https://nomen.dteske.dev/api/auth/callback/dteske`.

Set these secrets on the Nomen Worker:

- `AUTH_CLIENT_ID` and `AUTH_CLIENT_SECRET` from the registration script.
- `BETTER_AUTH_SECRET` with a unique, stable secret generated with `openssl rand -hex 32`.
- `GOOGLE_API_KEY` for the optional name suggestion features.

The production origin is set in `wrangler.toml`. For local sign-in, copy `.dev.vars.example` to `.dev.vars` and register a separate client for `http://localhost:8787`. Set `AUTH_ISSUER` to the issuer of the local auth service.

## Migrations and deployment

Apply D1 migrations before deploying the Worker. Use the same database used by the existing Nomen Worker so the name list carries forward.

```sh
npx wrangler d1 migrations apply nomen-db --remote
npm run build
npx wrangler deploy
```

The migration keeps existing names as a starter list. Groups start with empty voting histories. The old votes table is retained for rollback. Names added after deployment belong to the group that added them. Invite links are single-use and expire in seven days. Each match is a name you and at least one other member of your current group both liked.

## Verify locally

```sh
npm run lint
npm test -- --run
npm run build
npm run test:worker
npx wrangler d1 migrations apply nomen-db --local
npx wrangler dev
```

The Worker test exercises sign-in with a fixture OIDC provider and local D1, including the upgrade from the original schema. It does not use production OAuth credentials or the production database.

## Pull request previews

Cloudflare Workers Builds builds each non-production branch with npm and runs
`npm exec --yes --package=wrangler@4.160.0 -- wrangler preview --config wrangler.preview.toml`.
The separate entry point serves the frontend without a database or sign-in.
Use the newest Cloudflare link on the PR. Only main uses the production configuration.
