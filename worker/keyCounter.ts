/**
 * The Durable Object behind the API's keys (src/api/keys.ts holds the logic):
 * one instance per key, named by the key's SHA-256, and one per client IP to
 * count keys minted. SQLite-backed (wrangler.jsonc `new_sqlite_classes`).
 */
import { ledger } from '../src/api/keys';

export class ApiKeyCounter {
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit')) || 0;
    const now = new Date();
    const s = this.state.storage;
    switch (url.pathname) {
      case '/create':
        await ledger.create(s, now);
        return Response.json({ ok: true });
      case '/use':
        return Response.json(await ledger.use(s, now, limit, true));
      case '/count':
        // A counter with no key behind it: keys minted per IP.
        return Response.json(await ledger.use(s, now, limit, false));
      case '/usage':
        return Response.json(await ledger.usage(s, now, limit));
      default:
        return new Response('Not found', { status: 404 });
    }
  }
}
