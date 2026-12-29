import { SCALE, type Layer } from './network.ts';

/* Writes the network as an ONNX file in memory, for the runtime that works on the processor. That way the site carries
   the numbers once, and the graphics chip and the processor use the same. The format is protobuf: tagged fields. */

const join = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const count = (n: number) => {
  const out: number[] = [];
  for (; n > 127; n = Math.floor(n / 128)) out.push((n & 127) | 128);
  return new Uint8Array([...out, n]);
};
const int = (field: number, n: number) => join([count(field << 3), count(n)]);
const bytes = (field: number, ...b: Uint8Array[]) => {
  const all = join(b);
  return join([count((field << 3) | 2), count(all.length), all]);
};
const text = (field: number, s: string) => bytes(field, new TextEncoder().encode(s));

const tensor = (name: string, shape: number[], data: Float32Array) =>
  bytes(5, ...shape.map((d) => int(1, d)), int(2, 1), text(8, name), bytes(9, new Uint8Array(data.buffer, data.byteOffset, data.byteLength)));
const setting = (name: string, v: number | string | number[]) =>
  bytes(5, text(1, name), ...(typeof v === 'number' ? [int(3, v), int(20, 2)] : typeof v === 'string' ? [text(4, v), int(20, 3)] : [...v.map((x) => int(8, x)), int(20, 7)]));
const node = (type: string, inputs: string[], output: string, settings: Record<string, number | string | number[]> = {}) =>
  bytes(1, ...inputs.map((i) => text(1, i)), text(2, output), text(4, type), ...Object.entries(settings).map(([k, v]) => setting(k, v)));
const picture = (field: number, name: string, h: string, w: string) =>
  bytes(field, text(1, name), bytes(2, bytes(1, int(1, 1), bytes(2, bytes(1, int(1, 1)), bytes(1, int(1, 3)), bytes(1, text(2, h)), bytes(1, text(2, w))))));

/** Takes `in` (1, 3, h, w), 0 to 1, and gives `out` (1, 3, 4h, 4w). */
export function toOnnx(network: Layer[]): Uint8Array {
  const parts: Uint8Array[] = [text(2, 'upscale')];
  let last = 'in';
  network.forEach((l, i) => {
    parts.push(tensor(`w${i}`, [l.outputs, l.inputs, 3, 3], l.weights), tensor(`b${i}`, [l.outputs], l.bias));
    parts.push(node('Conv', [last, `w${i}`, `b${i}`], (last = `c${i}`), { kernel_shape: [3, 3], pads: [1, 1, 1, 1] }));
    if (!l.slopes) return;
    parts.push(tensor(`s${i}`, [l.outputs, 1, 1], l.slopes), node('PRelu', [last, `s${i}`], (last = `a${i}`)));
  });
  // The network only draws what is missing. The picture itself, each pixel repeated, is added at the end
  const each = SCALE * SCALE;
  const repeat = new Float32Array(3 * each * 3);
  for (let c = 0; c < 3; c++) for (let i = 0; i < each; i++) repeat[(c * each + i) * 3 + c] = 1;
  parts.push(tensor('repeat', [3 * each, 3, 1, 1], repeat), node('Conv', ['in', 'repeat'], 'plain', { kernel_shape: [1, 1] }));
  parts.push(node('Add', [last, 'plain'], 'sum'), node('DepthToSpace', ['sum'], 'out', { blocksize: SCALE, mode: 'CRD' }));
  parts.push(picture(11, 'in', 'h', 'w'), picture(12, 'out', 'H', 'W'));
  return join([int(1, 8), bytes(7, ...parts), bytes(8, text(1, ''), int(2, 17))]);
}
