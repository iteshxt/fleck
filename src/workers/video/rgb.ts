// Firefox hands out decoded H.264 frames as BGRX. Convert back to I420 with the video's own matrix so the edit and
// the encoder work on planes, as in Chrome, and the colour tags stay true.
const COEFF: Record<string, [number, number]> = { bt709: [0.2126, 0.0722], smpte170m: [0.299, 0.114], bt470bg: [0.299, 0.114], 'bt2020-ncl': [0.2627, 0.0593] };

export const isRgb = (f: string) => f === 'BGRX' || f === 'BGRA' || f === 'RGBX' || f === 'RGBA';
export const i420Layout = (w: number, h: number) => {
  const cw = (w + 1) >> 1, ch = (h + 1) >> 1;
  return { size: w * h + 2 * cw * ch, layout: [{ offset: 0, stride: w }, { offset: w * h, stride: cw }, { offset: w * h + cw * ch, stride: cw }] };
};

/** src is tightly described by offset and stride; dst is packed I420 (see i420Layout). */
export function rgbToI420(src: Uint8Array, offset: number, stride: number, format: string, w: number, h: number, matrix: string, fullRange: boolean, dst: Uint8Array): void {
  const [kr, kb] = COEFF[matrix] ?? COEFF.bt709!;
  const kg = 1 - kr - kb;
  const ys = fullRange ? 1 : 219 / 255, cs = fullRange ? 1 : 224 / 255, y0 = fullRange ? 0 : 16;
  const S = 65536; // fixed point
  const r8 = format[0] === 'R' ? 0 : 2, b8 = 2 - r8;
  const yr = Math.round(kr * ys * S), yg = Math.round(kg * ys * S), yb = Math.round(kb * ys * S), yo = y0 * S + S / 2;
  const cu = cs / (2 * (1 - kb)), cv = cs / (2 * (1 - kr));
  const ur = Math.round(-kr * cu * S), ug = Math.round(-kg * cu * S), ub = Math.round((1 - kb) * cu * S);
  const vr = Math.round((1 - kr) * cv * S), vg = Math.round(-kg * cv * S), vb = Math.round(-kb * cv * S);
  const co = 128.5 * S;
  for (let y = 0, d = 0; y < h; y++) for (let x = 0, p = offset + y * stride; x < w; x++, p += 4) {
    dst[d++] = (yr * src[p + r8]! + yg * src[p + 1]! + yb * src[p + b8]! + yo) >> 16;
  }
  const { layout } = i420Layout(w, h);
  let u = layout[1]!.offset, v = layout[2]!.offset;
  for (let y = 0; y < h; y += 2) {
    const p0 = offset + y * stride, p1 = y + 1 < h ? p0 + stride : p0;
    for (let x = 0; x < w; x += 2) {
      const a = p0 + x * 4, c = p1 + x * 4, n = x + 1 < w ? 4 : 0;
      const r = src[a + r8]! + src[a + n + r8]! + src[c + r8]! + src[c + n + r8]!;
      const g = src[a + 1]! + src[a + n + 1]! + src[c + 1]! + src[c + n + 1]!;
      const b = src[a + b8]! + src[a + n + b8]! + src[c + b8]! + src[c + n + b8]!;
      // Floats here: the 4-pixel sum times 16.16 coefficients would overflow 32 bits
      dst[u++] = Math.min(255, Math.max(0, (co + (ur * r + ug * g + ub * b) / 4) / S));
      dst[v++] = Math.min(255, Math.max(0, (co + (vr * r + vg * g + vb * b) / 4) / S));
    }
  }
}
