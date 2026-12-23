import type { VideoSample } from 'mediabunny';
import type { Rect } from '../../engine/video/mask.ts';
import type { YuvFrame } from '../../engine/video/index.ts';
import { JobError } from '../protocol.ts';
import { i420Layout, isRgb, rgbToI420 } from './rgb.ts';

type Planes = [PlaneLayout, PlaneLayout, PlaneLayout];
export interface ReadFrame {
  frame: YuvFrame;
  data: Uint8Array<ArrayBuffer>;
  layout: PlaneLayout[];
  colorSpace: VideoColorSpaceInit;
}

function toI420(raw: Uint8Array, from: PlaneLayout[], format: string, width: number, height: number, colour: VideoColorSpaceInit, out: Uint8Array): void {
  if (isRgb(format)) {
    rgbToI420(raw, from[0]!.offset, from[0]!.stride, format, width, height, colour.matrix ?? 'bt709', colour.fullRange === true, out);
    return;
  }
  const [Y, U, V] = i420Layout(width, height).layout as Planes;
  for (let y = 0; y < height; y++) {
    const o = from[0]!.offset + y * from[0]!.stride;
    out.set(raw.subarray(o, o + width), Y.offset + y * Y.stride);
  }
  const cw = (width + 1) >> 1;
  const ch = (height + 1) >> 1;
  for (let y = 0; y < ch; y++) {
    for (const [plane, to] of [[0, U], [1, V]] as const) {
      const src = format === 'I420' ? from[plane + 1]! : from[1]!;
      const o = src.offset + y * src.stride;
      const d = to.offset + y * to.stride;
      if (format === 'I420') out.set(raw.subarray(o, o + cw), d);
      else for (let x = 0; x < cw; x++) out[d + x] = raw[o + x * 2 + plane]!; // NV12: U and V take turns
    }
  }
}

/**
 * Turns decoded frames into I420 planes. Chrome hands out I420, Safari NV12, Firefox and Android RGB.
 * The buffers are reused, so finish with one frame before reading the next. Closes the sample.
 * With `area` (even-aligned) only that part is copied, which is much quicker.
 */
export function createFrameReader(source: VideoColorSpaceInit, area?: Rect) {
  const tagged = !!(source.primaries || source.transfer || source.matrix);
  let raw = new Uint8Array(0);
  let planes = new Uint8Array(0);
  let ctx: OffscreenCanvasRenderingContext2D | null = null;
  const buffer = (size: number) => {
    if (raw.length !== size) raw = new Uint8Array(size);
    return raw;
  };

  return async (sample: VideoSample): Promise<ReadFrame> => {
    let format: string = sample.format ?? 'none';
    const whole = sample.visibleRect;
    const { width, height } = area ? { width: area.w, height: area.h } : whole;
    const rect = area && { rect: { x: whole.left + area.x, y: whole.top + area.y, width, height } };
    const given = sample.colorSpace.toJSON();
    let from: PlaneLayout[] | undefined;
    try {
      if (format === 'I420' || format === 'NV12' || isRgb(format)) {
        from = await sample.copyTo(buffer(sample.allocationSize(rect)), rect).catch(() => undefined);
      }
      if (!from) {
        // Frames that stay on the graphics chip report no format; ask for RGB, and go through a canvas as a last resort
        const rgb = { ...rect, format: 'RGBX', colorSpace: 'srgb' } as VideoFrameCopyToOptions;
        try {
          if (sample.allocationSize(rgb) === width * height * 4) {
            from = await sample.copyTo(buffer(width * height * 4), rgb);
            format = 'RGBX';
          }
        } catch {
          from = undefined;
        }
      }
      if (!from) {
        ctx ??= new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new JobError('no-video', 'No way to read frames');
        const frame = sample.toVideoFrame();
        ctx.drawImage(frame, -(area?.x ?? 0), -(area?.y ?? 0), whole.width, whole.height);
        frame.close();
        raw = new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer);
        from = [{ offset: 0, stride: width * 4 }];
        format = 'RGBA';
      }
    } finally {
      sample.close();
    }

    // An RGB frame can call its matrix "rgb" and its range full. Taken at its word for a video without colour tags,
    // that shifts the brightness, so assume what such videos are: limited-range BT.709.
    const guess = isRgb(format) && (!given.matrix || given.matrix === 'rgb') ? { ...given, matrix: 'bt709' as const, fullRange: false } : given;
    const colorSpace = tagged ? source : guess;
    const { size, layout } = i420Layout(width, height);
    if (planes.length !== size) planes = new Uint8Array(size);
    toI420(raw, from, format, width, height, colorSpace, planes);
    const [Y, U, V] = layout as Planes;
    return {
      data: planes,
      layout,
      colorSpace,
      frame: { width, height, y: planes.subarray(Y.offset), u: planes.subarray(U.offset), v: planes.subarray(V.offset), strideY: Y.stride, strideU: U.stride, strideV: V.stride },
    };
  };
}

/**
 * Copy of the lower-right part of a frame, which is all the detector looks at. Width, height and coordinates stay those
 * of the whole frame while the stride is only as wide as the crop, so most of the picture is never stored.
 * Never read it left of width - span.
 */
export function cropSample(f: YuvFrame): YuvFrame {
  const short = Math.min(f.width, f.height);
  const span = Math.min(short, (Math.ceil(short * 0.5) + 3) & ~3);
  const crop = (src: Uint8Array, stride: number, w: number, h: number, s: number) => {
    const out = new Uint8Array(h * s + w);
    for (let y = h - s; y < h; y++) out.set(src.subarray(y * stride + w - s, y * stride + w), y * s + w - s);
    return out;
  };
  const cw = (f.width + 1) >> 1;
  const ch = (f.height + 1) >> 1;
  const half = span >> 1;
  return {
    width: f.width,
    height: f.height,
    y: crop(f.y, f.strideY, f.width, f.height, span),
    u: crop(f.u, f.strideU, cw, ch, half),
    v: crop(f.v, f.strideV, cw, ch, half),
    strideY: span,
    strideU: half,
    strideV: half,
  };
}
