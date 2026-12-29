// The code that runs the cut-out model is used as it comes, outside the bundle, because it starts its own workers.
// Too large for the repository, so it is copied from the package before every build.
import { copyFile, mkdir } from 'node:fs/promises';

const FROM = 'node_modules/onnxruntime-web/dist/';
const TO = 'public/runtime/';
await mkdir(TO, { recursive: true });
// Named .js, because not every server knows that .mjs is JavaScript, and browsers refuse it then
for (const file of ['ort.wasm.min.mjs', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) await copyFile(FROM + file, TO + file.replace('.mjs', '.js'));
