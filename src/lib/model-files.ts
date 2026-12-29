// What the background remover needs besides the page: loaded once, then kept in the browser's own storage. Its normal
// cache is no safe place for files this large.
export const RUNTIME = '/runtime/1.31.1/';
export const MODEL = '/models/u2netp-1.onnx';
/** Packed, because not every server packs this kind of file on the way */
export const ENGINE = `${RUNTIME}ort-wasm-simd-threaded.wasm.gz`;
const STORE = 'cut-out-1.31.1-1';
const NEWS = 'cut-out-files';
const TOTAL = 4_574_861 + 3_827_372;

export interface Files { model: Uint8Array; engine: Uint8Array }

const store = async () => (typeof caches === 'undefined' ? null : caches.open(STORE).catch(() => null));

async function read(url: string, tell: (bytes: number) => void): Promise<Uint8Array> {
  const kept = await store();
  const old = await kept?.match(url);
  if (old) {
    const bytes = new Uint8Array(await old.arrayBuffer());
    tell(bytes.length);
    return bytes;
  }
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`No ${url}`);
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    size += value.length;
    tell(value.length);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  // Full storage is no reason to fail
  await kept?.put(url, new Response(bytes)).catch(() => {});
  return bytes;
}

/**
 * Both files, from storage or from the site. If the page is already loading them, a worker waits for that instead of
 * loading them again, and hears how far it is.
 */
export async function getFiles(tell: (done: number) => void = () => {}): Promise<Files> {
  const news = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(NEWS);
  if (news) news.onmessage = (e: MessageEvent<number>) => tell(e.data);
  const load = async () => {
    let size = 0;
    const add = (bytes: number) => {
      size += bytes;
      const done = Math.min(1, size / TOTAL);
      tell(done);
      news?.postMessage(done);
    };
    return { model: await read(MODEL, add), engine: await read(ENGINE, add) };
  };
  try {
    return await (typeof navigator.locks === 'undefined' ? load() : navigator.locks.request(NEWS, load));
  } finally {
    news?.close();
  }
}

/** Throws away what an older version of the site kept. */
export async function tidy(): Promise<void> {
  if (typeof caches === 'undefined') return;
  for (const name of await caches.keys()) if (name.startsWith('cut-out-') && name !== STORE) await caches.delete(name);
}

export async function unpack(bytes: Uint8Array): Promise<ArrayBuffer> {
  // A server that announces the packing has it undone by the browser already
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.slice().buffer;
  return new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
