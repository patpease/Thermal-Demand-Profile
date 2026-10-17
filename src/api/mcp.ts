/**
 * `/mcp` (PLAN §8): a remote MCP server, Streamable HTTP, stateless. Each
 * POST carries one JSON-RPC message (or a batch) and is answered with
 * application/json; there is no session and no server-sent stream, so GET
 * and DELETE are 405. Nothing is stored.
 *
 * Three tools: `generate_profiles` (the REST batch, its CSV returned INLINE
 * as a text/csv resource with a short summary per run — large answers may
 * strain an agent, accepted for the proof of concept), `list_building_types`
 * and `get_input_schema`. Only `generate_profiles` needs a key and counts
 * against its 100 a day.
 */
import { APP_VERSION, BRAND } from '../config/branding.ts';
import { longTable } from './output.ts';
import type { ParsedRequest } from './request.ts';
import { RequestError } from './request.ts';
import type { BatchResult } from './runner.ts';
import { buildingTypes, inputSchema } from './schema.ts';

export const MCP_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;

export interface McpDeps {
  /** Null when the request may proceed (and is counted); else the refusal. */
  admit: () => Promise<Response | null>;
  run: (body: unknown) => Promise<{ parsed: ParsedRequest; batch: BatchResult }>;
  reply: (status: number, body: unknown, extra?: Record<string, string>) => Response;
}

interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

const unitsArg = { type: 'object', properties: { units: { enum: ['IP', 'SI'], default: 'IP' } }, additionalProperties: false };

export const TOOLS = [
  {
    name: 'generate_profiles',
    title: 'Generate 8760 load profiles',
    description:
      'Hourly heating, cooling and domestic hot water for 1–10 buildings: the 8760 as CSV (one long table with run_id), with design-day and coincident peaks per run. Values are in the request\'s units. Required per run: mix, a site or lat/lon, gfa, storeys, floor_to_floor, wwr, and envelope u_wall, u_window, u_roof, u_ground and shgc — the tool has no published defaults for these and will say so rather than guess. Call get_input_schema for every field.',
    inputSchema: inputSchema('IP'),
  },
  { name: 'list_building_types', title: 'List building types', description: 'The 15 building types, with their cited defaults and hot water by climate zone.', inputSchema: unitsArg },
  { name: 'get_input_schema', title: 'Get the input schema', description: 'The JSON Schema of a generate_profiles request, every field with its unit and range.', inputSchema: unitsArg },
] as const;

const text = (t: string) => ({ type: 'text', text: t });
const toolError = (message: string) => ({ content: [text(message)], isError: true });

function summary(b: BatchResult): string {
  const lines = b.runs.map(
    (r) =>
      `${r.id}: ${r.matched ?? r.site ?? `${r.latitude.toFixed(2)}, ${r.longitude.toFixed(2)}`}, zone ${r.zone}, ${r.weather}. Design-day heating ${r.designHeating}; cooling ${r.designCooling}. Coincident peaks ${r.coincidentHeating} / ${r.coincidentCooling}. Annual heating ${r.annualHeating}, cooling ${r.annualCooling}. DHW peak ${r.dhwPeak}. Simultaneous ${r.simultaneousHours} h.`,
  );
  for (const e of b.errors) lines.push(`${e.id}: not run — ${e.message}`);
  return lines.join('\n');
}

async function call(name: string, args: Record<string, unknown>, deps: McpDeps) {
  const units = args['units'] === 'SI' ? 'SI' : 'IP';
  switch (name) {
    case 'list_building_types':
      return { content: [text(JSON.stringify({ units, types: buildingTypes(units) }))] };
    case 'get_input_schema':
      return { content: [text(JSON.stringify(inputSchema(units)))] };
    case 'generate_profiles': {
      const refused = await deps.admit();
      if (refused) return toolError(((await refused.json()) as { message: string }).message);
      try {
        const { batch } = await deps.run(args);
        if (batch.runs.length === 0) return toolError(`No run could be computed.\n${summary(batch)}`);
        return {
          content: [text(summary(batch)), { type: 'resource', resource: { uri: 'thermal-demand://profiles.csv', mimeType: 'text/csv', text: longTable(batch) } }],
        };
      } catch (e) {
        if (e instanceof RequestError) return toolError(e.message);
        throw e;
      }
    }
    default:
      return null;
  }
}

async function answer(msg: RpcRequest, deps: McpDeps): Promise<object | null> {
  const id = msg.id ?? null;
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid request.');
  // A notification (no id) is acknowledged with nothing.
  if (msg.id === undefined) return null;
  switch (msg.method) {
    case 'initialize': {
      const asked = msg.params?.['protocolVersion'];
      const protocolVersion = (MCP_PROTOCOLS as readonly unknown[]).includes(asked) ? asked : MCP_PROTOCOLS[0];
      return ok({
        protocolVersion,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'thermal-demand-profile-studio', title: BRAND.appName, version: APP_VERSION },
        instructions: 'generate_profiles returns an 8760 heating, cooling and hot water CSV. Call get_input_schema first; required values without a published default are reported missing, never guessed.',
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = msg.params?.['name'];
      const args = (msg.params?.['arguments'] ?? {}) as Record<string, unknown>;
      if (typeof name !== 'string') return fail(-32602, 'tools/call needs a tool name.');
      const result = await call(name, args, deps);
      return result ? ok(result) : fail(-32602, `No tool called "${name}".`);
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}.`);
  }
}

export async function handleMcp(request: Request, deps: McpDeps): Promise<Response> {
  if (request.method !== 'POST') return deps.reply(405, { message: 'This MCP server is stateless: POST a JSON-RPC message.' }, { Allow: 'POST, OPTIONS' });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return deps.reply(400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error.' } });
  }
  const messages = Array.isArray(body) ? (body as RpcRequest[]) : [body as RpcRequest];
  const answers = (await Promise.all(messages.map((m) => answer(m ?? {}, deps)))).filter((a): a is object => a !== null);
  // Notifications only: accepted, nothing to say.
  if (answers.length === 0) return deps.reply(202, {});
  return deps.reply(200, Array.isArray(body) ? answers : answers[0]);
}
