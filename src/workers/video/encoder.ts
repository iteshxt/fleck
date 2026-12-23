/** Encodes a few frames for real. Some Safari versions say yes to a setting and then never return a frame. */
async function tryEncoder(width: number, height: number, codec: string, wait: number): Promise<boolean> {
  const config: VideoEncoderConfig = { codec, width, height, bitrate: 8_000_000, framerate: 24, bitrateMode: 'variable' };
  let encoder: VideoEncoder | undefined;
  let timer = 0;
  try {
    if (!(await VideoEncoder.isConfigSupported(config)).supported) return false;
    let frames = 0;
    let firstIsKey = false;
    let sameSize = true;
    const trouble = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('No answer')), wait) as unknown as number;
      encoder = new VideoEncoder({
        error: reject,
        output(chunk, meta) {
          if (frames++ === 0) firstIsKey = chunk.type === 'key';
          const d = meta?.decoderConfig;
          if (d?.codedWidth && d.codedHeight) sameSize &&= d.codedWidth === width && d.codedHeight === height;
        },
      });
    });
    trouble.catch(() => {});
    encoder!.configure(config);
    const data = new Uint8Array(width * height + 2 * ((width + 1) >> 1) * ((height + 1) >> 1)).fill(128);
    for (let i = 0; i < 12; i++) {
      for (let y = 0; y < height; y++) data.fill(40 + ((y + i * 8) & 127), y * width, (y + 1) * width);
      const frame = new VideoFrame(data, { format: 'I420', codedWidth: width, codedHeight: height, timestamp: Math.round((i * 1e6) / 24) });
      encoder!.encode(frame, { keyFrame: i === 0 });
      frame.close();
    }
    await Promise.race([encoder!.flush(), trouble]);
    return frames === 12 && firstIsKey && sameSize;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    if (encoder && encoder.state !== 'closed') encoder.close();
  }
}

const known = new Map<string, Promise<string | null>>();

/** The H.264 profile this browser can really save at this size, or null. */
export function findCodec(width: number, height: number): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined' || typeof VideoFrame === 'undefined') return Promise.resolve(null);
  const key = `${width}x${height}`;
  let codec = known.get(key);
  if (!codec) {
    codec = (async () => {
      const level = width * height <= 1920 * 1088 ? '28' : '33';
      for (const c of [`avc1.6400${level}`, `avc1.4240${level}`]) if (await tryEncoder(width, height, c, 4000)) return c;
      return null;
    })();
    known.set(key, codec);
  }
  return codec;
}
