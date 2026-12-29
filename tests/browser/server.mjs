// Serves the built site the way the host does: clean addresses, the headers from vercel.json, and the 404 page.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml', '.wasm': 'application/wasm' };
const headers = Object.fromEntries(JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.map((h) => [h.key, h.value]));
const isFile = (p) => statSync(p, { throwIfNoEntry: false })?.isFile();

createServer((req, res) => {
  const path = join('out', normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  const file = [path, `${path}.html`, join(path, 'index.html')].find(isFile);
  const found = file ?? 'out/404.html';
  // The host packs text
  const packed = /\.(html|js|css|svg|txt|xml)$/.test(found) && /gzip/.test(req.headers['accept-encoding'] ?? '') ? gzipSync(readFileSync(found)) : null;
  const size = packed?.length ?? statSync(found).size;
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
  const start = range ? +range[1] : 0;
  const end = range?.[2] ? +range[2] : size - 1;
  // What may be kept for good, as in vercel.json
  const kept = /^\/(runtime|models|[^/]+\/_next\/static)\//.test(req.url);
  res.writeHead(file ? (range ? 206 : 200) : 404, {
    ...headers, ...(kept && { 'Cache-Control': 'public, max-age=31536000, immutable' }), 'Content-Type': TYPES[extname(found)] ?? 'application/octet-stream', 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
    ...(packed && { 'Content-Encoding': 'gzip' }),
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  });
  if (packed) res.end(packed);
  else createReadStream(found, { start, end }).pipe(res);
}).listen(Number(process.env.PORT ?? 4310), '127.0.0.1');
