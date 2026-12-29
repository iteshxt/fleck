'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { bench, type Item, type Problem } from '@/lib/bench';
import { fromRule, LONGEST, sayBytes, targetSize, toRule, type Format } from '@/lib/fit';
import { fitName, saveBlob, zipFiles } from '@/lib/save';
import { Mat } from './mat';
import { SteelRule } from './steel-rule';
import styles from './fit-tool.module.css';

const FORMATS: [Format, string][] = [['jpeg', 'JPG'], ['png', 'PNG'], ['webp', 'WebP']];
const NAMES: Record<Format, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP' };
const RULE = 300;
/** The slider's last stop: any size */
const ANY = 350;
const PROBLEMS: Record<Problem, string> = {
  unreadable: 'This file could not be opened. Try a JPG, PNG or WebP.',
  'too-large': 'This picture is too large for this device. Try fewer pixels.',
  'too-tight': 'No picture fits in so few bytes. Allow a little more.',
  failed: 'Something went wrong with this picture. Try it again.',
};

/** A number that can be cleared and typed freely, and counts once it makes sense. */
function NumberField({ label, value, most, placeholder, onChange }: { label: string; value: number | null; most: number; placeholder?: string; onChange: (n: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text" inputMode="numeric" autoComplete="off" aria-label={label} placeholder={placeholder} value={draft ?? value ?? ''}
      onFocus={(e) => {
        setDraft(String(value ?? ''));
        e.target.select();
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onChange={(e) => {
        const text = e.target.value.replace(/\D/g, '').slice(0, 6);
        setDraft(text);
        const n = Number(text);
        if (n > 0) onChange(Math.min(most, n));
        else if (placeholder) onChange(null);
      }}
    />
  );
}

/** Long names lose their middle, because names from one camera or tool often start the same. */
const short = (name: string) => (name.length > 22 ? `${name.slice(0, 8)}…${name.slice(-10)}` : name);

function sayResult(item: Item, format: Format, most: number | null): string {
  if (item.problem) return PROBLEMS[item.problem];
  const r = item.result;
  if (!r) return 'Measuring';
  const size = `${sayBytes(r.blob.size)}, was ${sayBytes(item.file.size)}.`;
  if (r.shrunk) return `${size} Made smaller, to ${r.width} × ${r.height}, to stay under ${sayBytes(most!)}.${format === 'png' ? ' A JPG or WebP can keep more pixels.' : ''}`;
  if (r.quality !== null && r.quality < 0.6) return `${size} That’s tight, so check the details.`;
  if (r.blob.size > item.file.size * 1.05) return `${size} Larger than before, because of the format or the added pixels.`;
  return size;
}

export function FitTool() {
  const { items, active, settings, webp, working, packing, notice } = useSyncExternalStore(bench.subscribe, bench.getSnapshot, bench.getServerSnapshot);
  const [over, setOver] = useState(false);
  const [free, setFree] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const item = items.find((i) => i.id === active);
  const own = item?.own ?? null;
  const target = own && targetSize(own, settings.shape);
  const sample = !items.length || Boolean(items[0]!.sample);
  const good = items.filter((i) => i.own || !i.problem);
  const many = items.length > 1;
  const { format, most } = settings;

  // Something to try straight away, and again when the last picture is taken off
  useEffect(() => {
    if (items.length) return;
    let gone = false;
    void fetch('/lighthouse-clean.webp').then((r) => r.blob()).then((b) => !gone && bench.add([new File([b], 'lighthouse.webp', { type: 'image/webp' })], true)).catch(() => {});
    return () => void (gone = true);
  }, [items.length]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => e.clipboardData?.files.length && bench.add([...e.clipboardData.files]);
    const block = (e: Event) => e.preventDefault();
    addEventListener('paste', onPaste);
    addEventListener('dragover', block);
    addEventListener('drop', block);
    return () => {
      removeEventListener('paste', onPaste);
      removeEventListener('dragover', block);
      removeEventListener('drop', block);
    };
  }, []);

  const drag = {
    onDragEnter: () => setOver(true),
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      bench.add([...e.dataTransfer.files]);
    },
  };
  const choose = () => input.current?.click();
  const named = (i: Item) => ({ name: fitName(i.file.name, i.result!.blob.type, i.result!.width, i.result!.height), blob: i.result!.blob });
  const save = async () => {
    if (!many) {
      if (item?.result) saveBlob(item.result.blob, named(item).name);
      return;
    }
    const made = await bench.makeAll();
    if (made?.length) saveBlob(await zipFiles(made.map(named)), 'fleck-images.zip');
  };
  const setSide = (side: 'width' | 'height', px: number | null) => {
    if (!px || !target) return;
    bench.change({ shape: free ? { kind: 'exact', ...target, [side]: px } : { kind: side, px } });
  };
  const toggleShape = (keep: boolean) => {
    setFree(!keep);
    if (keep && target) bench.change({ shape: { kind: 'width', px: target.width } });
  };
  const percent = settings.shape.kind === 'percent' ? settings.shape.value : own && target && !free ? Math.round((target.width / own.width) * 1000) / 10 : null;
  const shown = item?.result?.shrunk ? item.result : target;

  return (
    <section className={styles.tool} data-over={over} data-sample={sample} {...drag}>
      <div className={styles.words}>
        <h1>Convert, resize and shrink images</h1>
        <p>Pull the yellow corner, pick a format, or set a file size to stay under. Your images never leave your device.</p>
      </div>

      {item && shown ? (
        <Mat
          className={styles.place!} item={item} target={shown} free={free} busy={working} background={item.clear && format === 'jpeg' ? settings.background : null}
          onResize={(size) => bench.change({ shape: free ? { kind: 'exact', ...size } : { kind: 'width', px: size.width } })}
        />
      ) : (
        <div className={`${styles.place} ${styles.empty}`}>{item?.problem && <p>{PROBLEMS[item.problem]}</p>}</div>
      )}

      <div className={styles.desk}>
        <ul className={styles.tabs} aria-label="Images">
          {items.map((i) => (
            <li key={i.id} data-active={i.id === active}>
              <button type="button" title={i.sample ? undefined : i.file.name} aria-current={i.id === active} onClick={() => bench.show(i.id)}>{i.sample ? 'Sample picture' : short(i.file.name)}</button>
              {!i.sample && <button type="button" className={styles.off} aria-label={`Take ${i.file.name} off the mat`} onClick={() => bench.remove(i.id)}>×</button>}
            </li>
          ))}
          {!sample && <li><button type="button" onClick={choose}>Add images</button></li>}
        </ul>

        <div className={styles.paper}>
          <fieldset className={styles.format}>
            <legend>Format</legend>
            <div className={styles.cells}>
              {FORMATS.map(([value, name]) => (
                <label key={value}>
                  <input type="radio" name="format" value={value} checked={format === value} disabled={value === 'webp' && !webp} onChange={() => bench.change({ format: value })} />
                  <span>{name}</span>
                </label>
              ))}
            </div>
            {item?.clear && format === 'jpeg' ? (
              <label className={styles.fill}><input type="color" value={settings.background} onChange={(e) => bench.change({ background: e.target.value })} /> behind clear parts</label>
            ) : (
              <p>{!webp ? 'This browser can’t save WebP' : { jpeg: 'For photos', png: 'For graphics', webp: 'Small, for the web' }[format]}</p>
            )}
          </fieldset>

          <fieldset className={styles.pixels}>
            <legend>Pixels</legend>
            <div className={styles.sides}>
              <NumberField label="Width in pixels" value={target?.width ?? null} most={LONGEST} onChange={(n) => setSide('width', n)} />
              <span aria-hidden="true">×</span>
              <NumberField label="Height in pixels" value={target?.height ?? null} most={LONGEST} onChange={(n) => setSide('height', n)} />
              <select aria-label="Percent of the original" value={percent !== null && [100, 75, 50, 25].includes(percent) ? percent : ''} onChange={(e) => {
                setFree(false);
                bench.change({ shape: { kind: 'percent', value: Number(e.target.value) } });
              }}>
                <option value="" disabled>{percent === null ? 'Crop' : `${Math.round(percent)}%`}</option>
                {[100, 75, 50, 25].map((p) => <option key={p} value={p}>{p}%</option>)}
              </select>
            </div>
            <label className={styles.keep}><input type="checkbox" checked={!free} onChange={(e) => toggleShape(e.target.checked)} /> Keep the shape</label>
          </fieldset>

          <fieldset className={styles.weight}>
            <legend>File size</legend>
            <div className={styles.limit}>
              <span>Under</span>
              <NumberField label="Largest file size in KB" value={most === null ? null : Math.round(most / 1000)} most={100_000} placeholder="any" onChange={(n) => bench.change({ most: n ? n * 1000 : null })} />
              <span>KB</span>
            </div>
            <SteelRule open>
              {item?.result && <span className={styles.now} style={{ left: `calc(16px + (100% - 32px) * ${(toRule(item.result.blob.size) * RULE) / ANY})` }} aria-hidden="true" />}
              <input
                type="range" min={0} max={ANY} aria-label="Largest file size" aria-valuetext={most === null ? 'No limit' : `Under ${sayBytes(most)}`}
                value={most === null ? ANY : Math.round(toRule(most) * RULE)}
                onChange={(e) => bench.change({ most: Number(e.target.value) > RULE ? null : fromRule(Number(e.target.value) / RULE) })}
              />
            </SteelRule>
          </fieldset>

          <div className={styles.action}>
            {sample ? (
              <button type="button" className={styles.go} onClick={choose}>Choose images</button>
            ) : (
              <button type="button" className={styles.go} onClick={save} disabled={!good.length || packing !== null || (!many && (working || !item?.result))}>
                {packing !== null ? `Making ${Math.min(packing + 1, items.length)} of ${items.length}` : many ? `Download all ${good.length}` : `Download ${NAMES[format]}`}
              </button>
            )}
          </div>
          <p className={styles.result} role="status" data-problem={Boolean(item?.problem)}>
            {notice ?? (item && (!working || item.problem) ? sayResult(item, format, most) : 'Measuring')}
          </p>
        </div>
      </div>
      <input ref={input} type="file" hidden multiple accept="image/*" onChange={(e) => {
        bench.add([...(e.target.files ?? [])]);
        e.target.value = '';
      }} />
      <p className={styles.drophere} aria-hidden="true">Let go to lay it on the mat</p>
    </section>
  );
}
