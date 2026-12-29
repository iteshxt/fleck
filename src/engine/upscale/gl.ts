import type { Upscaler } from './gpu.ts';
import { CHANNELS, SCALE, type Layer } from './network.ts';

/* The network on the graphics chip for browsers without WebGPU. A pixel's 64 numbers lie in 16 layers of a texture, four
   in each. A drawing step can fill four of them, so every layer of the network takes four steps. */

const AT_ONCE = 4;
const GROUPS = CHANNELS / 4;

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

const lines = (n: number, line: (i: number) => string) => Array.from({ length: n }, (_, i) => line(i)).join('\n');
const convolution = (first: boolean, bend: boolean) => {
  const from = first ? 1 : GROUPS;
  return `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform ${first ? 'sampler2D' : 'sampler2DArray'} before;
uniform ivec2 size;
layout(std140) uniform Net { mat4 net[${9 * from * AT_ONCE}]; vec4 bias[${AT_ONCE}]; vec4 slope[${AT_ONCE}]; };
${lines(AT_ONCE, (o) => `layout(location = ${o}) out vec4 o${o};`)}
void main() {
  ivec2 here = ivec2(gl_FragCoord.xy), at;
  vec4 v;
${lines(AT_ONCE, (o) => `  vec4 s${o} = bias[${o}];`)}
${lines(9, (k) => `  at = here + ivec2(${(k % 3) - 1}, ${Math.floor(k / 3) - 1});
  if (at.x >= 0 && at.y >= 0 && at.x < size.x && at.y < size.y) {
${lines(from, (i) => `    v = ${first ? 'vec4(texelFetch(before, at, 0).rgb, 0.0)' : `texelFetch(before, ivec3(at, ${i}), 0)`};
${lines(AT_ONCE, (o) => `    s${o} += net[${(k * from + i) * AT_ONCE + o}] * v;`)}`)}
  }`)}
${lines(AT_ONCE, (o) => (bend ? `  o${o} = mix(s${o} * slope[${o}], s${o}, greaterThanEqual(s${o}, vec4(0.0)));` : `  o${o} = s${o};`))}
}`;
};
/** Every pixel becomes 4 by 4, and the picture itself is added. */
const SPREAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray before;
uniform sampler2D picture;
out vec4 colour;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), at = p / ${SCALE}, part = p % ${SCALE};
  vec3 more = vec3(texelFetch(before, ivec3(at, part.y), 0)[part.x], texelFetch(before, ivec3(at, 4 + part.y), 0)[part.x], texelFetch(before, ivec3(at, 8 + part.y), 0)[part.x]);
  colour = vec4(texelFetch(picture, at, 0).rgb + more, 1.0);
}`;

/** One step's share of a layer, as the program's block expects it. */
function arrange(l: Layer, part: number): Float32Array {
  const from = Math.ceil(l.inputs / 4);
  const out = new Float32Array(9 * from * AT_ONCE * 16 + AT_ONCE * 8);
  let at = 0;
  for (let k = 0; k < 9; k++) for (let i = 0; i < from; i++) for (let o = 0; o < AT_ONCE; o++) for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++, at++) {
    const input = i * 4 + c;
    const output = (part * AT_ONCE + o) * 4 + r;
    if (input < l.inputs && output < l.outputs) out[at] = l.weights[(output * l.inputs + input) * 9 + k]!;
  }
  for (const [n, list] of [l.bias, l.slopes].entries()) for (let i = 0; i < AT_ONCE * 4; i++) out[at + n * AT_ONCE * 4 + i] = list?.[part * AT_ONCE * 4 + i] ?? 0;
  return out;
}

/** Sets the network up for pictures of up to `side` by `side`. Throws when the chip can't do it. */
export function onGl(gl: WebGL2RenderingContext, network: Layer[], side: number): Upscaler {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('No textures for the numbers');
  // Under its own name React's tools take it for a hook, and it fails on the development server
  const turnTo = gl.useProgram.bind(gl);
  const make = <T>(x: T | null): T => {
    if (!x) throw new Error('The graphics chip has no room');
    return x;
  };
  const build = (code: string) => {
    const p = make(gl.createProgram());
    for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, code]] as const) {
      const s = make(gl.createShader(kind));
      gl.shaderSource(s, text);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'The program was refused');
    return p;
  };
  const texture = (kind: number, format: number, w: number, h: number, depth?: number) => {
    const t = make(gl.createTexture());
    gl.bindTexture(kind, t);
    if (depth) gl.texStorage3D(kind, 1, format, w, h, depth);
    else gl.texStorage2D(kind, 1, format, w, h);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  };

  gl.bindVertexArray(make(gl.createVertexArray()));
  const programs = [build(convolution(true, true)), build(convolution(false, true)), build(convolution(false, false))];
  const spread = build(SPREAD);
  const picture = texture(gl.TEXTURE_2D, gl.RGBA8, side, side);
  const work = [0, 1].map(() => texture(gl.TEXTURE_2D_ARRAY, gl.RGBA16F, side, side, GROUPS));
  const targets = work.map((t) => Array.from({ length: GROUPS / AT_ONCE }, (_, part) => {
    const f = make(gl.createFramebuffer());
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const places = Array.from({ length: AT_ONCE }, (_, i) => gl.COLOR_ATTACHMENT0 + i);
    places.forEach((place, i) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, place, t, 0, part * AT_ONCE + i));
    gl.drawBuffers(places);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('These textures can’t be drawn on');
    return f;
  }));
  const result = make(gl.createFramebuffer());
  gl.bindFramebuffer(gl.FRAMEBUFFER, result);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture(gl.TEXTURE_2D, gl.RGBA8, side * SCALE, side * SCALE), 0);

  const steps = network.map((l, i) => ({
    program: programs[i === 0 ? 0 : l.slopes ? 1 : 2]!,
    before: i === 0 ? null : work[(i + 1) % 2]!,
    parts: Array.from({ length: Math.ceil(l.outputs / 4 / AT_ONCE) }, (_, part) => {
      const data = arrange(l, part);
      if (data.byteLength > gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE)) throw new Error('Too many numbers for one step');
      const b = make(gl.createBuffer());
      gl.bindBuffer(gl.UNIFORM_BUFFER, b);
      gl.bufferData(gl.UNIFORM_BUFFER, data, gl.STATIC_DRAW);
      return { numbers: b, target: targets[i % 2]![part]! };
    }),
  }));
  const at = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name);
  const sizes = programs.map((p) => {
    turnTo(p);
    gl.uniform1i(at(p, 'before'), 0);
    return at(p, 'size');
  });
  turnTo(spread);
  gl.uniform1i(at(spread, 'before'), 0);
  gl.uniform1i(at(spread, 'picture'), 1);
  const error = gl.getError();
  if (error) throw new Error(`WebGL ${error}`);

  // Lets the caller go on while the chip works. Not a timer, because browsers slow those down in tabs nobody looks at
  const channel = new MessageChannel();
  const turn = () => new Promise<void>((r) => {
    channel.port1.onmessage = () => r();
    channel.port2.postMessage(0);
  });

  return {
    async run(rgba, width, height) {
      if (width > side || height > side) throw new Error('Too large a piece');
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength));
      gl.activeTexture(gl.TEXTURE0);
      gl.viewport(0, 0, width, height);
      for (const [i, s] of steps.entries()) {
        turnTo(s.program);
        gl.uniform2i(sizes[programs.indexOf(s.program)]!, width, height);
        if (s.before) gl.bindTexture(gl.TEXTURE_2D_ARRAY, s.before);
        else gl.bindTexture(gl.TEXTURE_2D, picture);
        for (const p of s.parts) {
          gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, p.numbers);
          gl.bindFramebuffer(gl.FRAMEBUFFER, p.target);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        // Short pieces keep the rest of the screen moving
        if (i % 9 === 8) gl.flush();
      }
      turnTo(spread);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, work[(steps.length - 1) % 2]!);
      gl.bindFramebuffer(gl.FRAMEBUFFER, result);
      gl.viewport(0, 0, width * SCALE, height * SCALE);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.flush();
      await turn();
      const out = new Uint8Array(width * height * SCALE * SCALE * 4);
      gl.readPixels(0, 0, width * SCALE, height * SCALE, gl.RGBA, gl.UNSIGNED_BYTE, out);
      const wrong = gl.getError();
      if (gl.isContextLost()) throw new Error('The graphics chip went away');
      if (wrong) throw new Error(`WebGL ${wrong}`);
      return new Uint8ClampedArray(out.buffer);
    },
  };
}
