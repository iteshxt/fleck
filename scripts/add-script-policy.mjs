// Runs after the build. Next puts small inline scripts in every page, and they change with each build, so each page gets
// a policy that allows exactly the scripts it contains. The rest of the policy is sent as a header (see vercel.json).
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT = 'out';
const pages = (await readdir(OUT, { recursive: true })).filter((f) => f.endsWith('.html'));

for (const page of pages) {
  const path = join(OUT, page);
  const html = await readFile(path, 'utf8');
  const hashes = new Set();
  for (const [, attributes, code] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/\ssrc=/.test(attributes) && code) hashes.add(`'sha256-${createHash('sha256').update(code).digest('base64')}'`);
  }
  const policy = `<meta http-equiv="Content-Security-Policy" content="script-src 'self' ${[...hashes].join(' ')}">`;
  await writeFile(path, html.replace('<head>', `<head>${policy}`));
}
console.log(`Script policy added to ${pages.length} pages`);
