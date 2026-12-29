/** What a page's background is doing: waiting, following the work, or at rest after it. */
export type Phase = 'waiting' | 'working' | 'done';

/**
 * How much of a background may be seen at a place, from 0 to 1: nothing around the picture in the middle, everything in
 * the corners. All tool pages use the same curve, so none of them competes with the picture.
 */
export function quiet(x: number, y: number, width: number, height: number): number {
  const away = Math.hypot((x - width / 2) / (width * 0.58), (y - height * 0.5) / (height * 0.74));
  const edge = Math.min(1, Math.max(0, (away - 0.36) / 0.62));
  return edge * edge;
}

/** The same curve as something to draw with: what lies under it keeps only as much as the curve allows. */
export function hush(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const [a, b] = [width * 0.58, height * 0.74];
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.globalAlpha = 1;
  ctx.translate(width / 2, height / 2);
  ctx.scale(a, b);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  for (let i = 0; i <= 10; i++) {
    const e = Math.min(1, Math.max(0, (i / 10 - 0.36) / 0.62));
    g.addColorStop(i / 10, `rgb(0 0 0 / ${e * e})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(-width / a, -height / b, (width * 2) / a, (height * 2) / b);
  ctx.restore();
}

/** Distance from a box, 0 inside it. */
export const beside = (x: number, y: number, box: { left: number; top: number; right: number; bottom: number }): number =>
  Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
