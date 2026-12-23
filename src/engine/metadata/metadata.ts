// Lists and strips metadata from PNG, JPEG, WebP; lists it for MP4 and blanks what a fresh mux leaves behind.
// Pure byte work: compressed pixel data is copied through untouched. No dependencies; browser, worker and Node.

export type MetadataItem = { kind: string; where: string; bytes: number; detail?: string };
export type StripResult = { bytes: Uint8Array<ArrayBuffer>; removed: MetadataItem[]; orientation: number };
export type ImageFormat = 'png' | 'jpeg' | 'webp';

const ascii = (b: Uint8Array, o: number, n: number): string => {
  let s = '';
  for (let i = o; i < Math.min(o + n, b.length); i++) s += String.fromCharCode(b[i]!);
  return s;
};
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const concat = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const fromAscii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

export function sniff(b: Uint8Array): ImageFormat | 'mp4' | null {
  if (b[0] === 0x89 && ascii(b, 1, 3) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'webp';
  if (ascii(b, 4, 4) === 'ftyp') return 'mp4';
  return null;
}

/** Removes every metadata block. Orientation (if not 1) is kept as a minimal 26-byte EXIF block. */
export function stripImage(b: Uint8Array): StripResult {
  switch (sniff(b)) {
    case 'png': return stripPng(b);
    case 'jpeg': return stripJpeg(b);
    case 'webp': return stripWebp(b);
    default: throw new Error('Unsupported image format');
  }
}

export function listMetadata(b: Uint8Array): MetadataItem[] {
  return sniff(b) === 'mp4' ? listMp4(b) : stripImage(b).removed;
}

// ---- EXIF orientation -------------------------------------------------------------------------------------------

/** Orientation 1..8 from a TIFF block, or 1 if absent or malformed. */
export function readOrientation(t: Uint8Array): number {
  if (t.length < 14) return 1;
  const le = ascii(t, 0, 2) === 'II';
  if (!le && ascii(t, 0, 2) !== 'MM') return 1;
  const v = view(t);
  const ifd = v.getUint32(4, le);
  if (ifd + 2 > t.length) return 1;
  const n = v.getUint16(ifd, le);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > t.length) break;
    if (v.getUint16(e, le) === 0x0112) {
      const o = v.getUint16(e + 8, le);
      return o >= 1 && o <= 8 ? o : 1;
    }
  }
  return 1;
}

/** Smallest valid TIFF block holding only the orientation tag. */
const orientationTiff = (o: number) =>
  Uint8Array.of(0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0);

// ---- PNG --------------------------------------------------------------------------------------------------------

// Everything that affects how pixels look (or animate). All other chunks go, known or not.
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI',
  'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT']);

let crcTable: Uint32Array | undefined;
export function crc32(b: Uint8Array): number {
  crcTable ??= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n;
  });
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = view(out);
  v.setUint32(0, data.length);
  out.set(fromAscii(type), 4);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

const PNG_LABEL: Record<string, string> = { caBX: 'C2PA', eXIf: 'EXIF', tEXt: 'text', zTXt: 'text', iTXt: 'text or XMP', tIME: 'modification time' };

function stripPng(b: Uint8Array): StripResult {
  const v = view(b);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  const removed: MetadataItem[] = [];
  let orientation = 1;
  let o = 8;
  while (o + 12 <= b.length) {
    const len = v.getUint32(o);
    const type = ascii(b, o + 4, 4);
    const end = o + 12 + len;
    if (end > b.length) throw new Error(`Truncated PNG chunk ${type}`);
    if (type === 'eXIf') orientation = readOrientation(b.subarray(o + 8, o + 8 + len));
    if (PNG_KEEP.has(type)) {
      // eXIf must come before IDAT or IEND
      if (type === 'IEND' && orientation !== 1) parts.push(pngChunk('eXIf', orientationTiff(orientation)));
      parts.push(b.subarray(o, end));
    } else {
      const text = type.endsWith('Xt') ? ascii(b, o + 8, Math.min(len, 79)).split('\0')[0] : undefined;
      removed.push({ kind: PNG_LABEL[type] ?? 'other', where: `PNG ${type}`, bytes: len, detail: text });
    }
    o = end;
    if (type === 'IEND') break;
  }
  if (o < b.length) removed.push({ kind: 'trailing data', where: 'after IEND', bytes: b.length - o });
  return { bytes: concat(parts), removed, orientation };
}

// ---- JPEG -------------------------------------------------------------------------------------------------------

function classifyJpeg(marker: number, body: Uint8Array): { keep: boolean; kind: string } {
  const id = ascii(body, 0, 32);
  if (marker === 0xe0) return { keep: id.startsWith('JFIF\0'), kind: 'thumbnail' };
  if (marker === 0xe1 && id.startsWith('Exif\0')) return { keep: false, kind: 'EXIF' };
  if (marker === 0xe1 && id.startsWith('http://ns.adobe.com/')) return { keep: false, kind: 'XMP' };
  if (marker === 0xe2 && id.startsWith('ICC_PROFILE\0')) return { keep: true, kind: 'ICC' };
  if (marker === 0xe2 && id.startsWith('MPF\0')) return { keep: false, kind: 'multi-picture index' };
  if (marker === 0xeb) return { keep: false, kind: 'C2PA' }; // APP11 JUMBF
  if (marker === 0xed) return { keep: false, kind: 'IPTC' };
  if (marker === 0xee && id.startsWith('Adobe')) return { keep: true, kind: 'Adobe colour transform' };
  if (marker === 0xfe) return { keep: false, kind: 'comment' };
  if (marker >= 0xe0 && marker <= 0xef) return { keep: false, kind: 'other' };
  return { keep: true, kind: '' };
}

function stripJpeg(b: Uint8Array): StripResult {
  const v = view(b);
  const parts: Uint8Array[] = [];
  const removed: MetadataItem[] = [];
  let orientation = 1;
  let o = 2;
  while (o < b.length) {
    if (b[o] !== 0xff) throw new Error(`Bad JPEG marker at ${o}`);
    while (b[o + 1] === 0xff) o++; // fill bytes
    const m = b[o + 1]!;
    if (m === 0xd9) { parts.push(b.subarray(o, o + 2)); o += 2; break; }
    const end = o + 2 + v.getUint16(o + 2);
    if (end > b.length) throw new Error('Truncated JPEG segment');
    const body = b.subarray(o + 4, end);
    const c = classifyJpeg(m, body);
    if (c.kind === 'EXIF') orientation = readOrientation(body.subarray(6));
    if (c.keep) parts.push(b.subarray(o, end));
    else removed.push({ kind: c.kind, where: m === 0xfe ? 'JPEG COM' : `JPEG APP${m - 0xe0}`, bytes: body.length });
    o = end;
    if (m === 0xda) {
      // Entropy-coded data runs to the next real marker (not a stuffed 00 or a restart marker).
      const start = o;
      while (o < b.length && !(b[o] === 0xff && b[o + 1] !== 0 && !(b[o + 1]! >= 0xd0 && b[o + 1]! <= 0xd7) && b[o + 1] !== 0xff)) o++;
      parts.push(b.subarray(start, o));
    }
  }
  if (o < b.length) removed.push({ kind: 'trailing data', where: 'after EOI', bytes: b.length - o });
  const head: Uint8Array[] = [Uint8Array.of(0xff, 0xd8)];
  if (orientation !== 1) {
    const tiff = orientationTiff(orientation);
    const exif = concat([Uint8Array.of(0xff, 0xe1, 0, 8 + tiff.length), fromAscii('Exif\0\0'), tiff]);
    // JFIF, when present, must stay the first segment
    if (parts[0] && parts[0][1] === 0xe0) head.push(parts.shift()!);
    head.push(exif);
  }
  return { bytes: concat([...head, ...parts]), removed, orientation };
}

// ---- WebP -------------------------------------------------------------------------------------------------------

const WEBP_KEEP = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function stripWebp(b: Uint8Array): StripResult {
  const v = view(b);
  const parts: Uint8Array[] = [];
  const removed: MetadataItem[] = [];
  let orientation = 1;
  let vp8x: Uint8Array | null = null;
  const riffEnd = Math.min(b.length, 8 + v.getUint32(4, true));
  let o = 12;
  while (o + 8 <= riffEnd) {
    const type = ascii(b, o, 4);
    const len = v.getUint32(o + 4, true);
    const end = Math.min(o + 8 + len + (len & 1), b.length);
    if (o + 8 + len > b.length) throw new Error(`Truncated WebP chunk ${type}`);
    if (type === 'EXIF') {
      const body = b.subarray(o + 8, o + 8 + len);
      orientation = readOrientation(ascii(body, 0, 4) === 'Exif' ? body.subarray(6) : body);
    }
    if (type === 'VP8X') parts.push((vp8x = b.slice(o, end)));
    else if (WEBP_KEEP.has(type)) parts.push(b.subarray(o, end));
    else removed.push({ kind: type === 'EXIF' ? 'EXIF' : type === 'XMP ' ? 'XMP' : type === 'C2PA' ? 'C2PA' : 'other', where: `WebP ${type}`, bytes: len });
    o = end;
  }
  if (riffEnd < b.length) removed.push({ kind: 'trailing data', where: 'after RIFF', bytes: b.length - riffEnd });
  if (vp8x) vp8x[8] = vp8x[8]! & ~0x0c; // clear the EXIF and XMP flags
  if (orientation !== 1 && vp8x) {
    const tiff = orientationTiff(orientation);
    const h = new Uint8Array(8);
    h.set(fromAscii('EXIF'));
    view(h).setUint32(4, tiff.length, true);
    parts.push(h, tiff);
    vp8x[8] = vp8x[8]! | 0x08;
  }
  const body = concat(parts);
  const head = new Uint8Array(12);
  head.set(fromAscii('RIFF'));
  view(head).setUint32(4, 4 + body.length, true);
  head.set(fromAscii('WEBP'), 8);
  return { bytes: concat([head, body]), removed, orientation };
}

// ---- MP4 --------------------------------------------------------------------------------------------------------

type Box = { type: string; start: number; body: number; end: number; path: string };

function* boxes(b: Uint8Array, start: number, end: number, path = ''): Generator<Box> {
  const v = view(b);
  let o = start;
  while (o + 8 <= end) {
    let size = v.getUint32(o);
    let body = o + 8;
    if (size === 1) { size = Number(v.getBigUint64(o + 8)); body = o + 16; }
    if (size === 0) size = end - o;
    if (size < 8 || o + size > end) return;
    const type = ascii(b, o + 4, 4);
    yield { type, start: o, body, end: o + size, path: path + type };
    o += size;
  }
}
const MP4_CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'edts']);
function* walk(b: Uint8Array, start = 0, end = b.length, path = ''): Generator<Box> {
  for (const box of boxes(b, start, end, path)) {
    yield box;
    if (MP4_CONTAINERS.has(box.type)) yield* walk(b, box.body, box.end, `${box.path}/`);
  }
}

const C2PA_UUID = 'd8fec3d61b0e483c92975828877ec481';

function listMp4(b: Uint8Array): MetadataItem[] {
  const items: MetadataItem[] = [];
  const v = view(b);
  for (const box of walk(b)) {
    const bytes = box.end - box.body;
    if (box.type === 'uuid') {
      const id = Array.from(b.subarray(box.body, box.body + 16), (x) => x.toString(16).padStart(2, '0')).join('');
      items.push({ kind: id === C2PA_UUID ? 'C2PA' : 'uuid box', where: box.path, bytes, detail: id });
    } else if (box.type === 'udta' || box.type === 'meta') {
      items.push({ kind: 'tags', where: box.path, bytes });
    } else if (box.type === 'mvhd' || box.type === 'tkhd' || box.type === 'mdhd') {
      const t = b[box.body] === 1 ? Number(v.getBigUint64(box.body + 4)) : v.getUint32(box.body + 4);
      if (t) items.push({ kind: 'creation time', where: box.path, bytes: 4, detail: new Date((t - 2082844800) * 1000).toISOString() });
    } else if (box.type === 'hdlr') {
      const name = ascii(b, box.body + 24, bytes - 24).replace(/\0.*$/s, '');
      if (name && name !== 'VideoHandler' && name !== 'SoundHandler') items.push({ kind: 'handler name', where: box.path, bytes: name.length, detail: name });
    } else if (box.type === 'stbl') {
      for (const stsd of boxes(b, box.body, box.end)) if (stsd.type === 'stsd') for (const e of boxes(b, stsd.body + 8, stsd.end)) {
        const n = e.type === 'avc1' ? b[e.body + 42]! : 0;
        if (n) items.push({ kind: 'encoder name', where: `${box.path}/stsd/avc1`, bytes: n, detail: ascii(b, e.body + 43, Math.min(n, 31)) });
      }
    }
  }
  return items;
}

/**
 * Final pass over a freshly muxed MP4, in place (no box changes size): blanks the library name in the video sample
 * entry, uses generic handler names, and sets the colour tags to the source's own [primaries, transfer, matrix] codes.
 * Encoders do not always write what they were given (Firefox writes bt709), and they tag untagged sources; 2 means
 * "unspecified".
 */
export type ColourCodes = [primaries: number, transfer: number, matrix: number];
export function finishMp4(b: Uint8Array, colour?: ColourCodes): void {
  for (const box of walk(b)) {
    if (box.type === 'hdlr') {
      const sub = ascii(b, box.body + 8, 4);
      const name = fromAscii(sub === 'vide' ? 'VideoHandler' : sub === 'soun' ? 'SoundHandler' : '');
      if (box.end - (box.body + 24) <= name.length) continue;
      b.fill(0, box.body + 24, box.end);
      b.set(name, box.body + 24);
    } else if (box.type === 'stbl') {
      for (const stsd of boxes(b, box.body, box.end)) {
        if (stsd.type !== 'stsd') continue;
        for (const entry of boxes(b, stsd.body + 8, stsd.end)) {
          if (!['avc1', 'avc3', 'hvc1', 'hev1', 'av01', 'vp09'].includes(entry.type)) continue;
          b.fill(0, entry.body + 42, entry.body + 74); // compressorname
          if (!colour) continue;
          for (const c of boxes(b, entry.body + 78, entry.end)) {
            if (c.type === 'colr' && ascii(b, c.body, 4) === 'nclx') b.set(colour.flatMap((x) => [0, x]), c.body + 4);
            if (c.type === 'avcC') retagAvcC(b.subarray(c.body, c.end), colour);
          }
        }
      }
    }
  }
}

function retagAvcC(c: Uint8Array, colour: ColourCodes): void {
  let o = 6;
  for (let n = c[5]! & 31; n > 0; n--) {
    const len = (c[o]! << 8) | c[o + 1]!;
    const sps = c.subarray(o + 2, o + 2 + len);
    const patched = retagSps(sps, colour);
    if (patched.length === len) sps.set(patched);
    o += 2 + len;
  }
}

/** Sets colour primaries, transfer and matrix in an H.264 SPS NAL unit, if it carries them. */
export function retagSps(nal: Uint8Array, colour: ColourCodes): Uint8Array {
  const r: number[] = [];
  for (let i = 0, z = 0; i < nal.length; i++) { // remove emulation prevention
    if (z >= 2 && nal[i] === 3) { z = 0; continue; }
    r.push(nal[i]!);
    z = nal[i] === 0 ? z + 1 : 0;
  }
  let p = 8;
  const u = (n: number) => { let v = 0; while (n--) { v = v * 2 + ((r[p >> 3]! >> (7 - (p & 7))) & 1); p++; } return v; };
  const ue = () => { let n = 0; while (u(1) === 0) if (++n > 32) throw new Error('Bad SPS'); return 2 ** n - 1 + u(n); };
  const se = () => { const k = ue(); return k & 1 ? (k + 1) / 2 : -k / 2; };
  const profile = u(8); u(16); ue();
  if ([100, 110, 122, 244, 44, 83, 86, 118, 128].includes(profile)) {
    const chroma = ue();
    if (chroma === 3) u(1);
    ue(); ue(); u(1);
    if (u(1)) for (let i = 0; i < (chroma === 3 ? 12 : 8); i++) if (u(1)) {
      let last = 8, next = 8;
      for (let j = 0; j < (i < 6 ? 16 : 64); j++) { if (next) next = (last + se() + 256) % 256; last = next || last; }
    }
  }
  ue();
  const poc = ue();
  if (poc === 0) ue();
  else if (poc === 1) { u(1); se(); se(); for (let n = ue(); n > 0; n--) se(); }
  ue(); u(1); ue(); ue();
  if (!u(1)) u(1); // frame_mbs_only
  u(1);
  if (u(1)) { ue(); ue(); ue(); ue(); } // cropping
  if (!u(1)) return nal; // no VUI
  if (u(1) && u(8) === 255) u(32); // aspect ratio
  if (u(1)) u(1); // overscan
  if (!u(1)) return nal; // no video signal type
  u(4);
  if (!u(1)) return nal; // no colour description
  for (let i = 0; i < 24; i++, p++) {
    const bit = 7 - (p & 7);
    r[p >> 3] = (r[p >> 3]! & ~(1 << bit)) | (((colour[i >> 3]! >> (7 - (i & 7))) & 1) << bit);
  }
  const out: number[] = [];
  for (let i = 0, z = 0; i < r.length; i++) {
    if (z >= 2 && r[i]! <= 3) { out.push(3); z = 0; }
    out.push(r[i]!);
    z = r[i] === 0 ? z + 1 : 0;
  }
  return Uint8Array.from(out);
}

/**
 * Overwrites "user data unregistered" SEI units (where x264 and others write their name and settings) with spaces.
 * In place, so it works on a length-prefixed H.264 packet at any point before the file is written.
 */
export function blankEncoderSei(packet: Uint8Array, lengthSize = 4): void {
  for (let o = 0; o + lengthSize < packet.length;) {
    let n = 0;
    for (let i = 0; i < lengthSize; i++) n = n * 256 + packet[o + i]!;
    const nal = o + lengthSize;
    o = nal + n;
    if (n === 0 || o > packet.length) return; // not the layout we expect: leave it alone
    if ((packet[nal]! & 31) !== 6 || packet[nal + 1] !== 5) continue;
    let p = nal + 2;
    while (packet[p] === 255) p++; // payload size continuation
    packet.fill(0x20, p + 1, o - 1); // keep the trailing bits
  }
}
