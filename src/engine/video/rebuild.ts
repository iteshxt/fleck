// For strong logos (opacity above about 0.6). Reversing multiplies the codec noise by 1/(1-opacity),
// six times for the bright logo, so three weak sources are combined in one smooth solve per plane:
//   1. the pixels around the logo,
//   2. the previous cleaned frame, moved along with the camera,
//   3. the reversed signal, for luma only, with its unreliable brightness drift taken out.
import { dilate, notFull, solve3, touched, type Plane } from "./plane.ts";

/** Weights: g* act on differences between neighbours, w* on the values themselves. */
interface Weights {
  smooth: number;
  gPrev: number;
  wPrev: number;
  gRev: number;
  wRev: number;
  /** Observed pixels right next to the logo: real picture, but with codec ringing. */
  wRing: number;
}
const LUMA: Weights = { smooth: 0.1, gPrev: 6, wPrev: 0.1, gRev: 0.5, wRev: 0.1, wRing: 0.05 };
const CHROMA: Weights = { smooth: 0.1, gPrev: 6, wPrev: 0.1, gRev: 0, wRev: 0, wRing: 0 };
/** Squared gradient at which the surroundings count as half detailed, and the extra smoothing when they are flat. */
const DETAIL = 1;
const CALM_SMOOTH = 1;
const RING = 3;
const RIM = 2;

class Layer {
  readonly q: Plane;
  readonly known: Uint8Array;
  readonly cur: Float32Array;
  readonly pred: Float32Array;
  /** 1 = pixel was really seen, lower = it was itself rebuilt some frames ago. */
  readonly trust: Float32Array;
  readonly trustPred: Float32Array;
  private k: Weights;
  private ring: Uint8Array;
  private core: Uint8Array;
  private un: Int32Array;
  private coreAt: Int32Array;
  private depth: Float32Array;
  private rev: Float32Array;
  private tmp: Float32Array;
  private rhs: Float32Array;
  private right: Float32Array;
  private down: Float32Array;
  private diag: Float32Array;
  /** 0..1: how much real detail there is around each pixel, so how far the reversed signal is worth using. */
  private use: Float32Array;

  constructor(q: Plane, k: Weights) {
    this.q = q;
    this.k = k;
    const { w, h, shape } = q;
    const n = w * h;
    const F = () => new Float32Array(n);
    this.cur = F();
    this.pred = F();
    this.trust = F();
    this.trustPred = F();
    this.rev = F();
    this.tmp = F();
    this.rhs = F();
    this.right = F();
    this.down = F();
    this.diag = F();
    this.use = F();
    this.depth = F();
    const on = touched(shape);
    const area = dilate(on, w, h, RING);
    // The solver needs one known pixel on every side.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x === 0 || y === 0 || x === w - 1 || y === h - 1) area[y * w + x] = 0;
    this.known = area.map((v) => 1 - v);
    this.ring = area.map((v, i) => (v && !on[i] ? 1 : 0));
    this.core = dilate(notFull(shape), w, h, q.div === 1 ? RIM : 1).map((v, i) => (v || !area[i] ? 0 : 1));
    for (let d = 1, m = notFull(shape); d < w && m.includes(0); d++, m = dilate(m, w, h, 1)) for (let i = 0; i < n; i++) if (!m[i]) this.depth[i] = d / 10;
    const at = (m: Uint8Array) => Int32Array.from(Array.from(m.keys()).filter((i) => m[i]));
    this.un = at(area);
    this.coreAt = at(this.core);
  }

  /** Reverse the blend and smooth it, inside the core only. */
  private reverse(): void {
    const { rev, tmp, core, coreAt } = this;
    const { data, alpha, white, w } = this.q;
    for (const i of coreAt) rev[i] = (data[i]! - alpha[i]! * white) / (1 - alpha[i]!);
    for (let pass = 0; pass < 3; pass++) {
      tmp.set(rev);
      for (const i of coreAt) {
        let s = tmp[i]! * 2;
        let c = 2;
        if (core[i - 1]) { s += tmp[i - 1]!; c++; }
        if (core[i + 1]) { s += tmp[i + 1]!; c++; }
        if (core[i - w]) { s += tmp[i - w]!; c++; }
        if (core[i + w]) { s += tmp[i + w]!; c++; }
        rev[i] = s / c;
      }
    }
  }

  /** Local detail of the pixels that were really seen, spread into the hole by repeated smoothing. */
  private measureDetail(): void {
    const { known, use, tmp, rhs, un } = this;
    const { data, w, h, div } = this.q;
    // rhs = weight, use = weighted energy
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const ok = known[i] && x < w - 1 && y < h - 1 && known[i + 1] && known[i + w];
        rhs[i] = ok ? 1 : 0;
        use[i] = ok ? (data[i + 1]! - data[i]!) ** 2 + (data[i + w]! - data[i]!) ** 2 : 0;
      }
    const R = 8;
    for (const a of [use, rhs])
      for (let pass = 0; pass < 2; pass++) {
        for (let y = 0; y < h; y++) {
          let s = 0;
          for (let x = -R; x < w; x++) {
            if (x + R < w) s += a[y * w + x + R]!;
            if (x - R - 1 >= 0) s -= a[y * w + x - R - 1]!;
            if (x >= 0) tmp[y * w + x] = s;
          }
        }
        for (let x = 0; x < w; x++) {
          let s = 0;
          for (let y = -R; y < h; y++) {
            if (y + R < h) s += tmp[(y + R) * w + x]!;
            if (y - R - 1 >= 0) s -= tmp[(y - R - 1) * w + x]!;
            if (y >= 0) a[y * w + x] = s;
          }
        }
      }
    const c = DETAIL / (div * div);
    for (const i of un) { const e = rhs[i]! > 0 ? use[i]! / rhs[i]! : 0; use[i] = e / (e + c); }
  }

  /** Successive over-relaxation on the weighted least-squares system. */
  private solve(conf: number, useRev: boolean, iterations: number): void {
    const { un, ring, core, known, cur, pred, trustPred, rev, rhs, right, down, diag, use, k } = this;
    const { data, w } = this.q;
    rhs.fill(0);
    const edge = (i: number, j: number, into: Float32Array) => {
      // Little real detail around: lean on the surroundings, not on an old or noisy guess.
      const u = known[i] ? use[j]! : known[j] ? use[i]! : Math.min(use[i]!, use[j]!);
      let ww = k.smooth + CALM_SMOOTH * (1 - u);
      let t = 0;
      if (conf > 0) {
        const c = conf * k.gPrev * Math.min(trustPred[i]!, trustPred[j]!);
        ww += c;
        t += c * (pred[j]! - pred[i]!);
      }
      if (useRev && core[i] && core[j]) {
        const c = k.gRev * Math.min(use[i]!, use[j]!);
        ww += c;
        t += c * (rev[j]! - rev[i]!);
      } else if (ring[i] && ring[j]) {
        ww += k.wRing;
        t += k.wRing * (data[j]! - data[i]!);
      }
      into[i] = ww;
      rhs[i]! -= t;
      rhs[j]! += t;
    };
    for (const i of un) {
      edge(i, i + 1, right);
      edge(i, i + w, down);
      if (known[i - 1]) edge(i - 1, i, right);
      if (known[i - w]) edge(i - w, i, down);
    }
    for (const i of un) {
      let own = 0;
      if (useRev && core[i]) {
        const c = k.wRev * use[i]!;
        rhs[i]! += c * rev[i]!;
        own += c;
      }
      if (ring[i]) {
        rhs[i]! += k.wRing * data[i]!;
        own += k.wRing;
      }
      if (conf > 0) {
        const c = conf * k.wPrev * trustPred[i]!;
        rhs[i]! += c * pred[i]!;
        own += c;
      }
      diag[i] = 1.75 / (right[i - 1]! + right[i]! + down[i - w]! + down[i]! + own);
    }
    const n = un.length;
    for (let it = 0; it < iterations; it++)
      for (let q = 0; q < n; q++) {
        const i = un[it & 1 ? n - 1 - q : q]!;
        const s = rhs[i]! + right[i - 1]! * cur[i - 1]! + right[i]! * cur[i + 1]! + down[i - w]! * cur[i - w]! + down[i]! * cur[i + w]!;
        cur[i] = s * diag[i]! - 0.75 * cur[i]!;
      }
  }

  /** The part of (reversed - estimate) that only depends on the depth inside the logo: a + b*depth + c*depth^2. */
  private dome(): number[] {
    const { coreAt, rev, cur, depth } = this;
    const a = [[1e-3, 0, 0], [0, 1e-3, 0], [0, 0, 1e-3]];
    const b = [0, 0, 0];
    for (const i of coreAt) {
      const d = depth[i]!;
      const f = [1, d, d * d];
      const e = rev[i]! - cur[i]!;
      for (let r = 0; r < 3; r++) {
        b[r]! += f[r]! * e;
        for (let c = 0; c < 3; c++) a[r]![c]! += f[r]! * f[c]!;
      }
    }
    return solve3(a, b);
  }

  /** Largest dome value for the current plane data, with the surroundings as the only reference. */
  domeSize(): number {
    this.reverse();
    this.start(0);
    this.solve(0, false, 60);
    const [a, b, c] = this.dome() as [number, number, number];
    let worst = 0;
    for (const i of this.coreAt) worst = Math.max(worst, Math.abs(a + b * this.depth[i]! + c * this.depth[i]! ** 2));
    return worst;
  }

  private start(conf: number): void {
    const { un, known, cur, pred } = this;
    const { data, w } = this.q;
    if (conf > 0) {
      cur.set(data);
      for (const i of un) cur[i] = pred[i]!;
      return;
    }
    // No history: begin with straight lines from the left to the right edge of the hole.
    cur.set(data);
    for (let q = 0; q < un.length; q++) {
      const i = un[q]!;
      if (!known[i - 1]) continue;
      let e = i;
      while (!known[e]) e++;
      for (let j = i; j < e; j++) cur[j] = cur[i - 1]! + ((data[e]! - cur[i - 1]!) * (j - i + 1)) / (e - i + 1);
    }
  }

  run(conf: number, domeLimit: number): void {
    const { cur, rev, coreAt, depth, known, trust, trustPred, k } = this;
    this.measureDetail();
    this.start(conf);
    this.solve(conf, false, conf > 0 ? 24 : 50);
    if (k.wRev > 0) {
      this.reverse();
      const [a, b, c] = this.dome() as [number, number, number];
      const dead = Math.max(1, domeLimit / 5);
      for (const i of coreAt) {
        const e = a + b * depth[i]! + c * depth[i]! * depth[i]!;
        const d = rev[i]! - Math.max(-domeLimit, Math.min(domeLimit, e)) - cur[i]!;
        // Ignore small differences; more of them in clips whose core drifts a lot, because those are noisy too.
        rev[i] = cur[i]! + (d > dead ? d - dead : d < -dead ? d + dead : 0);
      }
      this.solve(conf, true, 24);
    }
    for (let i = 0; i < trust.length; i++) trust[i] = known[i] ? 1 : Math.max(0.15, 0.97 * conf * trustPred[i]!);
  }
}

/** Shift with cubic interpolation, edge pixels repeated: out(x) = src(x + d). */
function shift(src: Float32Array, w: number, h: number, dx: number, dy: number, out: Float32Array, tmp: Float32Array): void {
  const taps = (t: number) => [((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t] as const;
  const ix = Math.floor(dx);
  const iy = Math.floor(dy);
  const [a0, a1, a2, a3] = taps(dx - ix);
  const [b0, b1, b2, b3] = taps(dy - iy);
  const cl = (v: number, m: number) => (v < 0 ? 0 : v >= m ? m - 1 : v);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const r = y * w;
      const s = x + ix;
      tmp[r + x] = a0 * src[r + cl(s - 1, w)]! + a1 * src[r + cl(s, w)]! + a2 * src[r + cl(s + 1, w)]! + a3 * src[r + cl(s + 2, w)]!;
    }
  for (let y = 0; y < h; y++) {
    const s = y + iy;
    const r0 = cl(s - 1, h) * w;
    const r1 = cl(s, h) * w;
    const r2 = cl(s + 1, h) * w;
    const r3 = cl(s + 2, h) * w;
    for (let x = 0; x < w; x++) out[y * w + x] = b0 * tmp[r0 + x]! + b1 * tmp[r1 + x]! + b2 * tmp[r2 + x]! + b3 * tmp[r3 + x]!;
  }
}

export class Rebuild {
  private layers: Layer[];
  private size: number;
  private tmp: Float32Array;
  private have = false;
  private mx = 0;
  private my = 0;
  private domeLimit = 3;

  constructor(planes: Plane[], size: number) {
    this.layers = planes.map((q, i) => new Layer(q, i ? CHROMA : LUMA));
    this.size = size;
    this.tmp = new Float32Array(planes[0]!.data.length);
  }

  result(i: number): Float32Array {
    return this.layers[i]!.cur;
  }

  /** Start from a finished picture of the same area, made by another remover. */
  resume(clean: Float32Array[], trust: Float32Array[] | null): void {
    this.layers.forEach((l, i) => {
      l.cur.set(clean[i]!);
      if (trust) l.trust.set(trust[i]!);
      else l.trust.fill(1);
    });
    this.have = true;
    this.mx = this.my = 0;
  }

  trust(): Float32Array[] {
    return this.layers.map((l) => l.trust);
  }

  reset(): void {
    this.have = false;
    this.mx = this.my = 0;
  }

  /**
   * How far does the brightness of the reversed core drift in this clip? Read from samples whose surroundings
   * are close to a tilted plane, because there the hidden area is predictable.
   */
  learn(samples: Float32Array[]): void {
    const l = this.layers[0]!;
    const { w, h, data } = l.q;
    let sum = 0;
    let n = 0;
    for (const v of samples) {
      let c = 0, m = 0, xx = 0, yy = 0, xv = 0, yv = 0, vv = 0;
      for (let i = 0; i < v.length; i++) if (l.known[i]) { c++; m += v[i]!; }
      m /= c;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          if (!l.known[i]) continue;
          const X = x - (w - 1) / 2, Y = y - (h - 1) / 2, d = v[i]! - m;
          xx += X * X; yy += Y * Y; xv += X * d; yv += Y * d; vv += d * d;
        }
      if ((vv - (xv * xv) / xx - (yv * yv) / yy) / c > 16) continue;
      data.set(v);
      sum += l.domeSize() ** 2;
      n++;
    }
    if (n >= 3) this.domeLimit = Math.min(40, 2 * Math.sqrt(sum / n));
    this.reset();
  }

  /** Motion of the whole area since the last frame, from the pixels around the logo. */
  private motion(): void {
    const l = this.layers[0]!;
    const { w, h, data: cur } = l.q;
    const prev = l.cur;
    const known = l.known;
    const R = Math.min(12, Math.round(this.size * 0.42) - 4);
    const cost = (dx: number, dy: number, step: number) => {
      let s = 0;
      let n = 0;
      const y1 = Math.min(h, h - dy);
      const x1 = Math.min(w, w - dx);
      for (let y = Math.max(0, -dy); y < y1; y += step)
        for (let x = Math.max(0, -dx) + (y & 1), i = y * w + x; x < x1; x += 2, i += 2) {
          if (!known[i]) continue;
          const e = cur[i]! - prev[i + dy * w + dx]!;
          s += e * e;
          n++;
        }
      return s / n + 0.02 * (Math.abs(dx - this.mx) + Math.abs(dy - this.my));
    };
    let bx = 0;
    let by = 0;
    let best = Infinity;
    const tryAt = (x: number, y: number, step: number) => {
      const c = cost(x, y, step);
      if (c < best) { best = c; bx = x; by = y; }
    };
    for (let y = -R; y <= R; y += 2) for (let x = -R; x <= R; x += 2) tryAt(x, y, 3);
    const keep = [bx, by] as const;
    best = Infinity;
    for (const [x, y] of [keep, [0, 0], [Math.round(this.mx), Math.round(this.my)]] as const) if (Math.abs(x) <= R && Math.abs(y) <= R) tryAt(x, y, 1);
    for (let go = 0; go < 4; go++) {
      const x = bx;
      const y = by;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b) tryAt(x + a, y + b, 1);
      if (x === bx && y === by) break;
    }
    const sub = (a: number, c: number, b: number) => {
      const q = a - 2 * c + b;
      return q > 1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - b)) / q)) : 0;
    };
    const fx = bx + sub(cost(bx - 1, by, 1), best, cost(bx + 1, by, 1));
    const fy = by + sub(cost(bx, by - 1, 1), best, cost(bx, by + 1, 1));
    // Snap tiny values, so a still camera never blurs its own history.
    this.mx = Math.abs(fx) < 0.08 ? 0 : fx;
    this.my = Math.abs(fy) < 0.08 ? 0 : fy;
  }

  run(): void {
    let conf = 0;
    if (this.have) {
      this.motion();
      for (const l of this.layers) {
        const { w, h, div } = l.q;
        shift(l.cur, w, h, this.mx / div, this.my / div, l.pred, this.tmp);
        shift(l.trust, w, h, this.mx / div, this.my / div, l.trustPred, this.tmp);
        for (let i = 0; i < l.trustPred.length; i++) l.trustPred[i] = Math.max(0, Math.min(1, l.trustPred[i]!));
      }
      // How well does the moved previous frame explain the surroundings? A scene cut gives 0.
      const l = this.layers[0]!;
      const { w, h, data } = l.q;
      const c = Math.round(this.size * 0.15);
      let e = 0;
      let n = 0;
      for (let y = c; y < h - c; y++)
        for (let x = c; x < w - c; x++) {
          const i = y * w + x;
          if (!l.known[i]) continue;
          e += (data[i]! - l.pred[i]!) ** 2;
          n++;
        }
      e /= n;
      conf = e > 400 ? 0 : 1 / (1 + e / 20);
    }
    for (const l of this.layers) l.run(conf, this.domeLimit);
    this.have = true;
  }
}
