const EXTENSIONS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4' };

/** "photo.png" becomes "photo-fleck.png". The extension follows what was really saved. */
export function cleanName(original: string, type: string): string {
  const base = original.replace(/\.[^.]+$/, '') || 'file';
  return `${base}-fleck.${EXTENSIONS[type] ?? 'bin'}`;
}

/** "photo.png" becomes "photo-1080x810.jpg", so a new version never lands on top of the original. */
export function fitName(original: string, type: string, width: number, height: number): string {
  return `${original.replace(/\.[^.]+$/, '') || 'image'}-${width}x${height}.${EXTENSIONS[type] ?? 'bin'}`;
}

export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Some browsers start reading only after the click has been handled
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Puts files in a zip without compressing them again. Files with the same name get a number. */
export async function zipFiles(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const { zipSync } = await import('fflate');
  const entries: Record<string, Uint8Array> = {};
  for (const { name, blob } of files) {
    let unique = name;
    for (let n = 2; unique in entries; n++) unique = name.replace(/(\.[^.]+)$/, `-${n}$1`);
    entries[unique] = new Uint8Array(await blob.arrayBuffer());
  }
  return new Blob([zipSync(entries, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
}
