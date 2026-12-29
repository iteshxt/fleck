// The code that runs the cut-out model is used as it comes, outside the bundle, because it starts its own workers.
// Too large for the repository, so it is copied from the package before every build.
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const FROM = 'node_modules/onnxruntime-web/dist/';
const { version } = JSON.parse(await readFile('node_modules/onnxruntime-web/package.json', 'utf8'));
const TO = `public/runtime/${version}/`;
if (!(await readFile('src/lib/model-files.ts', 'utf8')).includes(`/runtime/${version}/`)) throw new Error(`Set the runtime version in src/lib/model-files.ts to ${version}`);
await rm('public/runtime', { recursive: true, force: true });
await mkdir(TO, { recursive: true });
// Named .js, because not every server knows that .mjs is JavaScript, and browsers refuse it then
for (const file of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs']) await copyFile(FROM + file, TO + file.replace('.mjs', '.js'));
await writeFile(`${TO}ort-wasm-simd-threaded.wasm.gz`, gzipSync(await readFile(`${FROM}ort-wasm-simd-threaded.wasm`), { level: 9 }));
