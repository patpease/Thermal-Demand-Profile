/**
 * Everything the UI reaches outside itself for: the relay, the bundled
 * sample year, and the engine. Passed in, so a DOM test can hand the app
 * a fixture and a main-thread engine.
 */
import type { WeatherYear } from '@peasestudio/weather';

import type { GetJson } from '../climate/client';
import type { ComputeRequest, ComputeResult } from '../engine/compute';
import type { WorkerRequest, WorkerResponse } from '../engine/worker';

export interface Engine {
  /** Resolves with the answer, or rejects with the engine's own message. */
  run(request: ComputeRequest): Promise<{ result: ComputeResult; ms: number }>;
  dispose(): void;
}

export interface Services {
  readonly getJson: GetJson;
  readonly loadSample: () => Promise<WeatherYear>;
  readonly createEngine: () => Engine;
}

const getJson: GetJson = async (path) => {
  const response = await fetch(path, { headers: { Accept: 'application/json' } });
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  if (!response.ok) throw new Error(body?.message ?? `The relay answered ${response.status}.`);
  return body;
};

/** The sample ships gzipped; a server may or may not have already undone that. */
async function loadSample(): Promise<WeatherYear> {
  const response = await fetch('/sample/boston-2024.json.gz');
  if (!response.ok) throw new Error(`The sample answered ${response.status}.`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = gzipped ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(bytes);
  return (JSON.parse(text) as { year: WeatherYear }).year;
}

function workerEngine(): Engine {
  const worker = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
  let next = 0;
  const pending = new Map<number, { resolve: (v: { result: ComputeResult; ms: number }) => void; reject: (e: Error) => void }>();
  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve({ result: e.data.result, ms: e.data.ms });
    else p.reject(new Error(e.data.message));
  };
  return {
    run(request) {
      const id = ++next;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, ...request } satisfies WorkerRequest);
      });
    },
    dispose: () => worker.terminate(),
  };
}

/** Where there is no Worker (a DOM test), the same function on this thread. */
export function mainThreadEngine(): Engine {
  return {
    async run(request) {
      const { compute } = await import('../engine/compute');
      const t0 = performance.now();
      const result = compute(request);
      return { result, ms: performance.now() - t0 };
    },
    dispose: () => {},
  };
}

export const browserServices: Services = {
  getJson,
  loadSample,
  createEngine: () => (typeof Worker === 'undefined' ? mainThreadEngine() : workerEngine()),
};
