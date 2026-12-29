// Green screen removal. No model: a pixel is as clear as it is green, measured against the green of the screen itself.
export type Rgb = readonly [number, number, number];

/** How much of a colour is screen: its strongest channel against the others. 0 for greys and other colours. */
interface Screen { main: 0 | 1 | 2; one: 0 | 1 | 2; two: 0 | 1 | 2; full: number }

function screenOf(key: Rgb): Screen {
  const main = key[1] >= key[2] ? 1 : 2;
  const one = main === 1 ? 0 : 0;
  const two = main === 1 ? 2 : 1;
  return { main, one, two, full: Math.max(24, key[main] - Math.max(key[one], key[two])) };
}

/** Strong green, or strong blue. A sky is blue too, but paler: it has more red in it. */
export const isScreenColour = ([r, g, b]: Rgb): boolean => (g > r + 38 && g > b + 24) || (b > r + 50 && b > g + 30 && r < b * 0.36);

/** Looks along the edges for one even green or blue. Null when the picture has no such screen. */
export function findScreen(rgba: Uint8ClampedArray, width: number, height: number): Rgb | null {
  const band = Math.max(2, Math.round(Math.min(width, height) * 0.06));
  const step = Math.max(1, Math.round(Math.min(width, height) / 160));
  let seen = 0;
  const found: [Rgb[], Rgb[]] = [[], []];
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    // The lower edge is often floor or feet
    if (x >= band && x < width - band && y >= band) continue;
    if (y > height * 0.85) continue;
    seen++;
    const i = (y * width + x) * 4;
    const c: Rgb = [rgba[i]!, rgba[i + 1]!, rgba[i + 2]!];
    if (isScreenColour(c)) found[c[1] > c[2] ? 0 : 1].push(c);
  }
  const most = found[0].length >= found[1].length ? found[0] : found[1];
  if (most.length < seen * 0.55) return null;
  const middle = (k: 0 | 1 | 2) => {
    const all = most.map((c) => c[k]).sort((a, b) => a - b);
    return { mid: all[all.length >> 1]!, spread: all[Math.floor(all.length * 0.85)]! - all[Math.floor(all.length * 0.15)]! };
  };
  const [r, g, b] = [middle(0), middle(1), middle(2)];
  // A lawn or a sky is green or blue as well, but far from even
  if (Math.max(r.spread, g.spread, b.spread) > 95) return null;
  return [r.mid, g.mid, b.mid];
}

/**
 * Makes the screen clear, in place. `strength` 0..1: more takes away more shadow and wrinkles, but also more of
 * thin and see-through things.
 */
export function removeScreen(rgba: Uint8ClampedArray, key: Rgb, strength = 0.5): void {
  const { main, one, two, full } = screenOf(key);
  // Clear from `high` up, solid below `low`, as parts of the screen's own green
  const high = 0.98 - strength * 0.62;
  const low = Math.max(0.02, high - 0.42) * 0.62;
  for (let i = 0; i < rgba.length; i += 4) {
    const m = rgba[i + main]!;
    const a = rgba[i + one]!;
    const b = rgba[i + two]!;
    const rest = a > b ? a : b;
    if (m <= rest) continue;
    // Darker screen is still screen: compare with how bright the pixel is, not only with the key
    const light = Math.max(0.35, Math.min(1.25, m / Math.max(1, key[main])));
    const green = (m - rest) / (full * light);
    let alpha = 1;
    if (green >= high) alpha = 0;
    else if (green > low) {
      const t = (green - low) / (high - low);
      alpha = 1 - t * t * (3 - 2 * t);
    }
    if (alpha === 0) {
      rgba[i + 3] = 0;
      continue;
    }
    if (alpha < 1) {
      // Take the screen's share out of the colour of half clear pixels
      const k = 1 - alpha;
      rgba[i + one] = (a - k * key[one] * light) / alpha;
      rgba[i + two] = (b - k * key[two] * light) / alpha;
    }
    // Green light that fell on the subject
    rgba[i + main] = Math.max(rgba[i + one]!, rgba[i + two]!) * 0.5 + (rgba[i + one]! + rgba[i + two]!) * 0.25;
    rgba[i + 3] = rgba[i + 3]! * alpha;
  }
}
