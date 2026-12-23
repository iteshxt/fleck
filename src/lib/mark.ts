/**
 * The Fleck mark: a disc that is solid on one side of a seam and specks on the other.
 * p places the seam: 0 is all specks, 0.5 is the logo, 1 is a solid disc.
 */
export interface Dot { x: number; y: number; seed: number }
export interface Speck { x: number; y: number; r: number }

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** Even spread over the disc on a sunflower spiral. */
export function makeDots(count: number): Dot[] {
  return Array.from({ length: count }, (_, i) => {
    const r = 47 * Math.sqrt((i + 0.5) / count);
    const a = i * GOLDEN + 0.6;
    return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a), seed: (i * 0.618) % 1 };
  });
}

/** Specks for one moment. `puff` (0..1) pushes them away from the disc, `t` makes them breathe. */
export function specks(dots: Dot[], p: number, puff = 0, t = 0): Speck[] {
  const seam = p * 100;
  const largest = 23 / Math.sqrt(dots.length / 3.2);
  return dots.map((d) => {
    const distance = Math.max(0, (d.x - seam) / 50);
    const visible = Math.min(1, Math.max(0, (d.x - seam - 1.5) / 5));
    const push = puff * (6 + 22 * d.seed) * Math.min(1, distance + 0.25);
    const size = largest * (1 - 0.6 * Math.min(1, distance)) * (1 + 0.1 * Math.sin(t + d.seed * 6.3));
    return { x: d.x + push, y: d.y + (push * (d.y - 50)) / 60, r: visible * size * (1 - 0.5 * puff * d.seed) };
  });
}

/** Outline of the solid part, left of the seam. */
export function solidPath(p: number): string {
  const seam = p * 100;
  if (seam <= 0.5) return '';
  if (seam >= 99.5) return 'M50 2a48 48 0 1 0 .01 0Z';
  const x = Math.min(97.9, Math.max(2.1, seam));
  const h = Math.sqrt(48 * 48 - (x - 50) ** 2);
  return `M${x.toFixed(2)} ${(50 - h).toFixed(2)}A48 48 0 ${x > 50 ? 1 : 0} 0 ${x.toFixed(2)} ${(50 + h).toFixed(2)}Z`;
}
