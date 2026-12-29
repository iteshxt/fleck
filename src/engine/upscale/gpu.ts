import { CHANNELS, SCALE, type Layer } from './network.ts';

/* The network on the graphics chip, with one small program for each kind of layer. A pixel's 64 numbers lie side by side
   as 16 groups of four, and four by four numbers of the network are worked out in one go. */

/** The parts of WebGPU used here. TypeScript doesn't know it yet. */
export interface Gpu {
  createShaderModule(d: { code: string }): object;
  createComputePipelineAsync(d: { layout: 'auto'; compute: { module: object; entryPoint: string } }): Promise<{ getBindGroupLayout(n: number): object }>;
  createBuffer(d: { size: number; usage: number }): GpuBuffer;
  createBindGroup(d: { layout: object; entries: { binding: number; resource: { buffer: GpuBuffer } }[] }): object;
  createCommandEncoder(): {
    beginComputePass(): { setPipeline(p: object): void; setBindGroup(n: number, g: object): void; dispatchWorkgroups(x: number, y: number): void; end(): void };
    copyBufferToBuffer(a: GpuBuffer, ao: number, b: GpuBuffer, bo: number, size: number): void;
    finish(): object;
  };
  queue: { writeBuffer(b: GpuBuffer, at: number, data: ArrayBufferView): void; submit(c: object[]): void; onSubmittedWorkDone(): Promise<void> };
  pushErrorScope(kind: 'validation' | 'out-of-memory'): void;
  popErrorScope(): Promise<{ message: string } | null>;
  lost: Promise<unknown>;
  destroy(): void;
}
interface GpuBuffer {
  mapAsync(mode: number): Promise<void>;
  getMappedRange(at: number, size: number): ArrayBuffer;
  unmap(): void;
}
const READ = 1;
const USE = { mapRead: 1, copySource: 4, copyTarget: 8, uniform: 64, storage: 128 };
/** Layers handed over at a time. Short pieces keep the rest of the screen moving. */
const AT_ONCE = 9;

type Kind = 'first' | 'middle' | 'last';
const program = (kind: Kind) => {
  const from = kind === 'first' ? 1 : CHANNELS / 4;
  const to = kind === 'last' ? (3 * SCALE * SCALE) / 4 : CHANNELS / 4;
  // Written out one by one: some drivers are slow with lists
  const each = (line: (o: number) => string) => Array.from({ length: to }, (_, o) => line(o)).join('\n');
  return `
@group(0) @binding(0) var<uniform> size: vec2<u32>;
@group(0) @binding(1) var<storage, read> net: array<mat4x4<f32>>;
@group(0) @binding(2) var<storage, read> rest: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read> before: array<${kind === 'first' ? 'u32' : 'vec4<f32>'}>;
@group(0) @binding(4) var<storage, read_write> after: array<${kind === 'last' ? 'u32' : 'vec4<f32>'}>;
${kind === 'last' ? '@group(0) @binding(5) var<storage, read> picture: array<u32>;' : ''}
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  if (id.x >= size.x || id.y >= size.y) { return; }
  let here = id.y * size.x + id.x;
${each((o) => `  var s${o} = rest[${o}];`)}
  for (var k = 0u; k < 9u; k++) {
    // Below zero wraps round to a large number, so one test finds both sides
    let x = id.x + k % 3u - 1u;
    let y = id.y + k / 3u - 1u;
    if (x >= size.x || y >= size.y) { continue; }
    for (var i = 0u; i < ${from}u; i++) {
      let v = ${kind === 'first' ? 'unpack4x8unorm(before[y * size.x + x])' : `before[(y * size.x + x) * ${from}u + i]`};
      let n = (k * ${from}u + i) * ${to}u;
${each((o) => `      s${o} += net[n + ${o}u] * v;`)}
    }
  }
${kind === 'last' ? `
  let plain = unpack4x8unorm(picture[here]);
  let sum = array<vec4<f32>, ${to}>(${Array.from({ length: to }, (_, o) => `s${o}`).join(', ')});
  for (var y = 0u; y < 4u; y++) {
    for (var x = 0u; x < 4u; x++) {
      let c = vec4<f32>(sum[y][x] + plain.r, sum[4u + y][x] + plain.g, sum[8u + y][x] + plain.b, 1.0);
      after[(id.y * 4u + y) * size.x * 4u + id.x * 4u + x] = pack4x8unorm(c);
    }
  }` : `
${each((o) => `  after[here * ${to}u + ${o}u] = select(s${o} * rest[${to + o}], s${o}, s${o} >= vec4<f32>());`)}`}
}`;
};

/** The network's numbers in the order the program reads them: place, group in, group out, then column by column. */
function arrange(l: Layer): Float32Array {
  const from = Math.ceil(l.inputs / 4);
  const to = l.outputs / 4;
  const out = new Float32Array(9 * from * to * 16);
  let at = 0;
  for (let k = 0; k < 9; k++) for (let i = 0; i < from; i++) for (let o = 0; o < to; o++) for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++, at++) {
    const input = i * 4 + c;
    if (input < l.inputs) out[at] = l.weights[((o * 4 + r) * l.inputs + input) * 9 + k]!;
  }
  return out;
}

export interface Upscaler {
  /** Four bytes for each pixel in, four bytes for each of the 16 times as many out. */
  run(rgba: Uint8Array | Uint8ClampedArray, width: number, height: number): Promise<Uint8ClampedArray>;
}

/** Sets the network up for pictures of up to `most` pixels. */
export async function onGpu(gpu: Gpu, network: Layer[], most: number): Promise<Upscaler> {
  gpu.pushErrorScope('out-of-memory');
  gpu.pushErrorScope('validation');
  const buffer = (size: number, usage: number, data?: ArrayBufferView) => {
    const b = gpu.createBuffer({ size, usage: usage | USE.copyTarget });
    if (data) gpu.queue.writeBuffer(b, 0, data);
    return b;
  };
  const kinds: Kind[] = ['first', 'middle', 'last'];
  const [first, middle, last] = await Promise.all(kinds.map((k) => gpu.createComputePipelineAsync({ layout: 'auto', compute: { module: gpu.createShaderModule({ code: program(k) }), entryPoint: 'main' } })));
  const size = buffer(16, USE.uniform);
  const picture = buffer(most * 4, USE.storage);
  const work = [0, 1].map(() => buffer(most * CHANNELS * 4, USE.storage));
  const result = buffer(most * SCALE * SCALE * 4, USE.storage | USE.copySource);
  const readable = buffer(most * SCALE * SCALE * 4, USE.mapRead);
  const steps = network.map((l, i) => {
    const pipeline = (i === 0 ? first : i === network.length - 1 ? last : middle)!;
    const net = arrange(l);
    const rest = Float32Array.from([...l.bias, ...(l.slopes ?? [])]);
    const buffers = [size, buffer(net.byteLength, USE.storage, net), buffer(rest.byteLength, USE.storage, rest), i === 0 ? picture : work[(i + 1) % 2]!, i === network.length - 1 ? result : work[i % 2]!];
    if (i === network.length - 1) buffers.push(picture);
    return { pipeline, group: gpu.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: buffers.map((b, binding) => ({ binding, resource: { buffer: b } })) }) };
  });
  const wrong = [await gpu.popErrorScope(), await gpu.popErrorScope()].find(Boolean);
  if (wrong) throw new Error(wrong.message);

  return {
    async run(rgba, width, height) {
      if (width * height > most) throw new Error('Too large a piece');
      gpu.queue.writeBuffer(size, 0, new Uint32Array([width, height]));
      gpu.queue.writeBuffer(picture, 0, rgba);
      const bytes = width * height * SCALE * SCALE * 4;
      for (let i = 0; i < steps.length; i += AT_ONCE) {
        const list = gpu.createCommandEncoder();
        const pass = list.beginComputePass();
        for (const s of steps.slice(i, i + AT_ONCE)) {
          pass.setPipeline(s.pipeline);
          pass.setBindGroup(0, s.group);
          pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
        }
        pass.end();
        if (i + AT_ONCE >= steps.length) list.copyBufferToBuffer(result, 0, readable, 0, bytes);
        gpu.queue.submit([list.finish()]);
      }
      await readable.mapAsync(READ);
      const out = new Uint8ClampedArray(readable.getMappedRange(0, bytes).slice(0));
      readable.unmap();
      return out;
    },
  };
}
