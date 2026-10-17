/**
 * The engine off the main thread: a run takes tens of milliseconds, and a
 * field being typed into must not wait for it. Each message carries an id;
 * the client keeps only the answer to its latest.
 */
import { compute } from './compute.ts';
import type { ComputeRequest } from './compute.ts';

export type WorkerRequest = { readonly id: number } & ComputeRequest;
export type WorkerResponse =
  | { readonly id: number; readonly ok: true; readonly result: ReturnType<typeof compute>; readonly ms: number }
  | { readonly id: number; readonly ok: false; readonly message: string };

const scope = self as unknown as { onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null; postMessage: (m: WorkerResponse) => void };

scope.onmessage = (e) => {
  const { id, ...request } = e.data;
  const t0 = performance.now();
  try {
    const result = compute(request);
    scope.postMessage({ id, ok: true, result, ms: performance.now() - t0 });
  } catch (err) {
    scope.postMessage({ id, ok: false, message: err instanceof Error ? err.message : String(err) });
  }
};
