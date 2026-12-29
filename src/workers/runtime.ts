import type * as Ort from 'onnxruntime-web';
import { RUNTIME, unpack } from '../lib/model-files.ts';

/** Starts the code that runs models on the processor. It stays outside the bundle, because it starts its own workers. */
export async function startRuntime(engine: Uint8Array, mostThreads: number): Promise<typeof Ort> {
  const { origin } = self.location;
  const ort = (await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ `${origin}${RUNTIME}ort.wasm.min.js`)) as typeof Ort;
  ort.env.wasm.wasmPaths = { mjs: `${origin}${RUNTIME}ort-wasm-simd-threaded.js` };
  ort.env.wasm.wasmBinary = await unpack(engine);
  // More cores need a page that is cut off from other sites, which the host's headers ask for
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, mostThreads) : 1;
  return ort;
}
