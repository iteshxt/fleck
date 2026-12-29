// What the AI tools need besides their pages: loaded once, then kept in the browser's own storage. Its normal cache is no
// safe place for files this large. The names carry a version.
export const RUNTIME = '/runtime/1.31.1/';
const FILES = {
  /** Finds the subject of a picture */
  cutout: { url: '/models/u2netp-1.onnx', bytes: 4_574_861 },
  /** Runs models on the processor. Packed, because not every server packs this kind of file on the way */
  engine: { url: `${RUNTIME}ort-wasm-simd-threaded.wasm.gz`, bytes: 3_827_372 },
  /** Draws missing detail */
  upscale: { url: '/models/general-x4v3-1.bin', bytes: 2_426_592 },
};
export type FileName = keyof typeof FILES;
export const ALL_FILES = Object.keys(FILES) as FileName[];
const STORE = 'fleck-files';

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

/** One file. If another part of the site is already loading it, this waits for that and hears how far it is. */
async function getFile(name: FileName, tell: (bytes: number) => void): Promise<Uint8Array> {
  const { url } = FILES[name];
  const news = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(url);
  if (news) news.onmessage = (e: MessageEvent<number>) => tell(e.data);
  const load = () => {
    let size = 0;
    return read(url, (bytes) => {
      size += bytes;
      tell(size);
      news?.postMessage(size);
    });
  };
  try {
    return await (typeof navigator.locks === 'undefined' ? load() : navigator.locks.request(url, load));
  } finally {
    news?.close();
  }
}

/** Files in the order they were asked for, from storage or from the site. */
export async function getFiles(names: readonly FileName[], tell: (done: number) => void = () => {}): Promise<Uint8Array[]> {
  const total = names.reduce((n, name) => n + FILES[name].bytes, 0);
  let before = 0;
  const out: Uint8Array[] = [];
  for (const name of names) {
    out.push(await getFile(name, (bytes) => tell(Math.min(1, (before + bytes) / total))));
    before += FILES[name].bytes;
  }
  return out;
}

/** Throws away what an older version of the site kept. */
export async function tidy(): Promise<void> {
  if (typeof caches === 'undefined') return;
  for (const name of await caches.keys()) if (name.startsWith('cut-out-')) await caches.delete(name);
  const kept = await store();
  const wanted = Object.values(FILES).map((f) => f.url);
  for (const r of (await kept?.keys()) ?? []) if (!wanted.includes(new URL(r.url).pathname)) await kept!.delete(r);
}

export async function unpack(bytes: Uint8Array): Promise<ArrayBuffer> {
  // A server that announces the packing has it undone by the browser already
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.slice().buffer;
  return new Response(new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
