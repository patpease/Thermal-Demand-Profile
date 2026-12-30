# Deploying

A Cloudflare **Worker** serving the built site as static assets, plus the
weather relay, the API (`/api/v1/*`) and MCP (`/mcp`). Not Pages: a
`functions/` directory is ignored, and the wrong `not_found_handling` would
answer `200` with the page shell for every unknown path.

Target: **`https://thermaldemand.peasestudio.com`**, the custom-domain route
in `wrangler.jsonc`; `BRAND.host` says the same. workers.dev is off
(`workers_dev: false`).

## Workers Builds from GitHub (how the siblings deploy)

Cloudflare dashboard → **Workers & Pages** → the Worker → **Settings → Build**
→ connect `patpease/Thermal-Demand-Profile`, or **Create → Import a
repository**.

| Setting | Value |
|---|---|
| Worker / project name | **`thermal-demand-profile`** (the dashboard Worker's name) — must equal `name` in `wrangler.jsonc` |
| Production branch | `main` |
| Root directory | *(blank — the repository root)* |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler versions upload` (the default; needs the `previews` block, which is there) |
| Build variables | none (`NODE_VERSION=22` only if the log shows an older Node) |

**The name is the setting that matters most here.** The `SELF` service binding
names this Worker (`services` in `wrangler.jsonc`), so a Worker under any
other name fails the deploy or binds to nothing. If the dashboard Worker was
created under another name, either rename it to
`thermal-demand-profile` or change `name` **and** the `SELF` service
in `wrangler.jsonc` together.

**The custom domain** is declared in `wrangler.jsonc` and attached on deploy.
If it was already attached by hand to this same Worker, nothing changes; if
it is attached to a different Worker, the deploy refuses — detach it there
first. `peasestudio.com` must be a zone on the same account.

Workers Builds runs `npm ci` from the committed lockfile, which installs the
`packages/weather` workspace too.

## What the first deploy creates by itself

- **The Durable Object** `ApiKeyCounter` (SQLite-backed, migration `v1`),
  which holds API keys and their daily counts. Nothing to make by hand;
  SQLite Durable Objects are on the free plan.
- **Observability** (Workers Logs) is on.

## Optional, and what happens without it

| Item | Without it |
|---|---|
| `RUN_TOKEN` secret (`npx wrangler secret put RUN_TOKEN`, any long random string) | API batches run in the request's own invocation (`X-Run-Mode: in-process`) and `/api/v1/_run` is a 404. Works; one CPU budget for the whole batch. |
| Workers Paid | The page is unaffected (the engine runs in the browser). The API's runs (~200 ms CPU each) exceed the free plan's 10 ms and fail. Owner, 16 Oct 2026: Paid after first feedback. |
| Web Analytics | Cloudflare injects its beacon; the CSP already allows both origins. |

## Feedback: one secret

The feedback form opens GitHub issues with one Worker secret,
`GITHUB_FEEDBACK_TOKEN`: a fine-grained GitHub token with **Issues: read and
write** on the tool repositories and nothing else. Add it under the Worker's
Settings, Variables and Secrets, or with
`npx wrangler secret put GITHUB_FEEDBACK_TOKEN`. Deploys keep it.

Without it, or once it expires, the form still opens: it keeps the visitor's
words and offers a prefilled GitHub issue or an email. A refused token is one
line in Workers Logs, `{"event":"feedback","result":"refused","status":401}`.
The rate limit (three a minute from one address) is in `wrangler.jsonc` and
needs no setup.

## After a deploy: check it

```bash
curl -sI https://thermaldemand.peasestudio.com/            # 200 text/html, a CSP header
curl -sI https://thermaldemand.peasestudio.com/assets/x.js # 404, cache-control no-store
curl -s  https://thermaldemand.peasestudio.com/api/v1/schema | head -c 200   # JSON
```

Then open it at desktop and 390 px in both themes, run the example, export a
chart and the CSV — a green build is not evidence the deploy works.

## From a terminal instead

```bash
npx wrangler login
npm run deploy     # typecheck + build + wrangler deploy
```
