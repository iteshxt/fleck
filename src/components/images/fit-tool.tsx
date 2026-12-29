'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { bench, type Item, type Problem } from '@/lib/bench';
import { centred, fromRule, LONGEST, mostTimes, sayBytes, targetSize, toRule, type Format, type Shape } from '@/lib/fit';
import { getLimits, isHandheld } from '@/lib/limits';
import { cleanName, saveBlob, zipFiles } from '@/lib/save';
import { FirstSight, Mat } from './mat';
import { NumberField } from './number-field';
import { SnapSlider } from './snap-slider';
import { Word } from './word';
import styles from './fit-tool.module.css';

const FORMATS: [Format, string, string][] = [['jpeg', 'JPG', 'For photos'], ['png', 'PNG', 'For graphics'], ['webp', 'WebP', 'For the web']];
const NAMES: Record<Format, string> = { jpeg: 'JPG', png: 'PNG', webp: 'WebP' };
const PERCENTS = [25, 50, 100, 200, 400];
const PERCENT_STOPS = PERCENTS.map((p) => Math.log2(p / 100));
/** Common proportions, cut from the middle */
const SHAPES: [number | null, string][] = [[null, 'Whole'], [1, 'Square'], [4 / 5, '4:5'], [16 / 9, '16:9'], [9 / 16, '9:16']];
const WEIGHTS = [100_000, 200_000, 500_000, 1_000_000];
/** Steps of the file size slider. After the last one comes a stop for any size. */
const RULE = 300;
const ANY = 330;
const WEIGHT_STOPS = [...WEIGHTS.map((w) => toRule(w) * RULE), ANY];
const PROBLEMS: Record<Problem, string> = {
  unreadable: 'This file could not be opened. Try a JPG, PNG or WebP.',
  'too-large': 'This picture is too large for this device. Try fewer pixels.',
  'too-tight': 'No picture fits in so few bytes. Allow a little more.',
  failed: 'Something went wrong with this picture. Try it again.',
};

/** Long names lose their middle, because names from one camera or tool often start the same. */
const short = (name: string) => (name.length > 26 ? `${name.slice(0, 10)}…${name.slice(-12)}` : name);
const tidy = (n: number) => Math.round(n * 10) / 10;

/** What happened to the picture, when that isn't plain from the sentence. */
function sayResult(item: Item, format: Format, most: number | null): string {
  if (item.problem) return PROBLEMS[item.problem];
  const r = item.result;
  if (!r) return 'Measuring';
  if (item.sample) return `A sample picture, now ${sayBytes(r.blob.size)} instead of ${sayBytes(item.file.size)}. ${isHandheld() ? 'Try the words above, or choose your own.' : 'Drop your own anywhere on this page.'}`;
  const size = `${short(item.file.name)} was ${sayBytes(item.file.size)} and becomes ${sayBytes(r.blob.size)}.`;
  if (r.shrunk) return `${size} It had to shrink to ${r.width} × ${r.height} to stay under ${sayBytes(most!)}.${format === 'png' ? ' A JPG or WebP can keep more pixels.' : ''}`;
  if (r.quality !== null && r.quality < 0.6) return `${size} That’s tight, so check the details.`;
  const own = item.crop ?? item.own!;
  const times = Math.max(r.width / own.width, r.height / own.height);
  if (times > 2.05) return `${size} Past 2× it gets softer, because the file holds no more detail.`;
  if (times <= 1 && r.blob.size > item.file.size * 1.05) return `${size} ${item.file.type === `image/${format}` ? 'Saving it again made it larger.' : 'It got larger because of the format.'}`;
  return size;
}

/** The size in words that are true for every picture in a set. */
function sayShape(shape: Shape): string {
  switch (shape.kind) {
    case 'percent': return shape.value === 100 ? 'their own size' : `${tidy(shape.value)}% of their size`;
    case 'width': return `${shape.px} pixels wide`;
    case 'height': return `${shape.px} pixels high`;
    case 'exact': return `${shape.width} × ${shape.height}`;
  }
}

export function FitTool() {
  const { items, active, settings, webp, working, enlarging, packing, phase, notice } = useSyncExternalStore(bench.subscribe, bench.getSnapshot, bench.getServerSnapshot);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const item = items.find((i) => i.id === active);
  /** The size at 100%: the picture, or the part of it that is kept */
  const own = item?.own ? (item.crop ?? item.own) : null;
  const { format, most, shape } = settings;
  const free = shape.kind === 'exact';
  const target = own && targetSize(own, shape);
  const times = own ? mostTimes(own, getLimits().pixels) : 1;
  const sample = !items.length || Boolean(items[0]!.sample);
  const good = items.filter((i) => i.own || !i.problem);
  const many = items.length > 1;
  const lost = Boolean(item?.problem) && !own;

  // While a change is worked out, the last answer stays, so the words don't jump
  const last = useRef({ id: 0, text: '', size: '' });
  if (item && last.current.id !== item.id) last.current = { id: item.id, text: '', size: '' };
  if (item && (item.result || item.problem) && !working) last.current = { id: item.id, text: sayResult(item, format, most).replace(/(\d) (?=[KM]?B)/g, '$1\u00a0'), size: item.result ? sayBytes(item.result.blob.size) : '' };

  // Something to try straight away, and again when the last picture is taken off
  useEffect(() => {
    if (items.length) return;
    let gone = false;
    void fetch('/train-clean.webp').then((r) => r.blob()).then((b) => !gone && bench.add([new File([b], 'train.webp', { type: 'image/webp' })], true)).catch(() => {});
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
  const named = (i: Item) => ({ name: cleanName(i.file.name, i.result!.blob.type), blob: i.result!.blob });
  const save = async () => {
    if (!many) {
      if (item?.result) saveBlob(item.result.blob, named(item).name);
      return;
    }
    const made = items.filter((i) => i.result);
    if (made.length) saveBlob(await zipFiles(made.map(named)), 'images-fleck.zip');
  };
  const setSide = (side: 'width' | 'height', px: number | null) => {
    if (!px || !target) return;
    bench.change({ shape: free ? { kind: 'exact', ...target, [side]: px } : { kind: side, px: Math.min(px, Math.floor(own![side] * times)) } });
  };
  const setPercent = (value: number) => bench.change({ shape: { kind: 'percent', value: Math.min(value, Math.floor(times * 100)) } });

  const percent = own && target && !free ? (shape.kind === 'percent' ? shape.value : tidy((target.width / own.width) * 100)) : null;
  /** The size as a percentage of the part it was made from, so that cutting leaves the scale alone. */
  const asPercent = (width: number): Shape => ({ kind: 'percent', value: shape.kind === 'percent' ? shape.value : (target!.width / width) * 100 });
  /** Pressed when the picture has exactly this cut. */
  const isCut = (ratio: number | null) => {
    if (!item?.own || !ratio) return !item?.crop;
    const c = centred(item.own, ratio);
    return Boolean(c && item.crop && c.x === item.crop.x && c.y === item.crop.y && c.width === item.crop.width && c.height === item.crop.height);
  };
  const cropped = items.some((i) => i.crop);
  const shown = item?.result?.shrunk ? item.result : target;
  const converted = phase === 'converted';
  const label = packing !== null ? `Making ${Math.min(packing + 1, items.length)} of ${items.length}`
    : converted ? (many ? `Download all ${good.length}` : `Download, ${last.current.size}`)
    : phase === 'converting' ? (enlarging !== null ? `Enlarging ${Math.round(enlarging * 100)}%` : 'Converting')
    : many ? `Convert all ${good.length}` : 'Convert';

  return (
    <section className={styles.tool} data-over={over} data-sample={sample} data-many={many} {...drag}>
      <div className={styles.words}>
        <h1>Resize, upscale and convert images</h1>
        <p className="lead">Pull the corner to resize, or an edge to crop. Your images never leave your device.</p>
      </div>

      <div className={styles.bench}>
        {many && (
          <ul className={styles.set} aria-label="Images">
            {items.map((i) => (
              <li key={i.id} data-problem={Boolean(i.problem)}>
                <button type="button" title={i.file.name} aria-label={`Show ${i.file.name}`} aria-current={i.id === active} onClick={() => bench.show(i.id)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {i.own ? <img src={i.url} alt="" decoding="async" draggable={false} /> : i.problem ? '!' : ''}
                </button>
                <button type="button" className={styles.off} aria-label={`Remove ${i.file.name}`} onClick={() => bench.remove(i.id)}>
                  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="m2 2 8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                </button>
              </li>
            ))}
          </ul>
        )}
        {item && shown ? (
          <Mat
            item={item} target={shown} free={free} most={times} busy={working} background={item.clear && format === 'jpeg' ? settings.background : null}
            phase={phase === 'open' ? 'waiting' : converted ? 'done' : 'working'} progress={packing !== null ? packing / items.length : enlarging} format={format}
            onCrop={many && free ? null : (crop, part) => bench.crop(item.id, crop, many ? undefined : asPercent(part.width))}
            onResize={(size) => bench.change({ shape: free ? { kind: 'exact', ...size } : { kind: 'width', px: size.width } })}
          />
        ) : (
          <FirstSight />
        )}

        <div className={styles.dock}>
          {lost ? (
            <p>{PROBLEMS[item!.problem!]}</p>
          ) : (
            <div>
              {!many ? 'Make it ' : shape.kind === 'percent' && shape.value === 100 ? 'Keep them at ' : 'Make them '}
              <Word name="Size" text={many ? sayShape(shape) : target ? `${target.width} × ${target.height}` : '…'} disabled={!target}>
                {(close) => (
                  <>
                    <div className={styles.fields}>
                      <NumberField label="Width in pixels" value={target?.width ?? null} most={LONGEST} onChange={(n) => setSide('width', n)} onDone={close} />
                      <span aria-hidden="true">×</span>
                      <NumberField label="Height in pixels" value={target?.height ?? null} most={LONGEST} onChange={(n) => setSide('height', n)} onDone={close} />
                      <span>or</span>
                      <NumberField label="Percent of the original" value={percent === null ? null : Math.round(percent)} most={Math.floor(times * 100)} onChange={(n) => n && setPercent(n)} onDone={close} />
                      <span>%</span>
                    </div>
                    <SnapSlider
                      label="Size compared with the original" says={percent === null ? 'Cropped' : `${Math.round(percent)}%`} min={-2} max={2} step={0.01} stops={PERCENT_STOPS}
                      value={own && target ? Math.log2(percent === null ? target.width / own.width : percent / 100) : 0} onChange={(v) => setPercent(tidy(2 ** v * 100))}
                    />
                    <div className={styles.stops}>
                      {PERCENTS.map((p) => <button key={p} type="button" aria-pressed={percent === p} disabled={p > times * 100} onClick={() => setPercent(p)}>{p === 100 ? 'Original' : `${p}%`}</button>)}
                    </div>
                    <p className={styles.sub} id="crop-to">{many ? 'Crop them all to' : 'Crop it to'}</p>
                    <div className={styles.stops} role="group" aria-labelledby="crop-to">
                      {SHAPES.map(([ratio, name]) => <button key={name} type="button" aria-pressed={isCut(ratio)} onClick={() => bench.cropAll(ratio, free && own ? asPercent(own.width) : undefined)}>{name}</button>)}
                    </div>
                    <label className={styles.keep}>
                      <input type="checkbox" checked={!free} onChange={(e) => target && bench.change({ shape: e.target.checked ? { kind: 'width', px: target.width } : { kind: 'exact', ...target } })} />
                      <span>Keep the shape{free && <small> Off: the picture is cropped to fit, never stretched.</small>}</span>
                    </label>
                  </>
                )}
              </Word>
              {many ? ', as ' : ', as a '}
              <Word name="Format" text={NAMES[format]}>
                {(close) => (
                  <>
                    <div className={styles.options}>
                      {FORMATS.map(([value, name, use]) => (
                        <button key={value} type="button" aria-pressed={format === value} disabled={value === 'webp' && !webp} onClick={() => {
                          bench.change({ format: value });
                          // A see-through picture still needs a colour behind it
                          if (value !== 'jpeg' || !item?.clear) close();
                        }}>{name}<small>{value === 'webp' && !webp ? 'Not in this browser' : use}</small></button>
                      ))}
                    </div>
                    {item?.clear && format === 'jpeg' && (
                      <label className={styles.keep}>
                        <input type="color" value={settings.background} onChange={(e) => bench.change({ background: e.target.value })} />
                        <span>Colour behind the clear parts<small> A JPG can’t be see-through.</small></span>
                      </label>
                    )}
                  </>
                )}
              </Word>
              {most === null ? ', at ' : ', under '}
              <Word name="File size" text={most === null ? 'any file size' : sayBytes(most).replace('.0', '')}>
                {(close) => (
                  <>
                    <div className={styles.fields}>
                      <span>Stay under</span>
                      <NumberField label="Largest file size in KB" value={most === null ? null : Math.round(most / 1000)} most={100_000} placeholder="any" onChange={(n) => bench.change({ most: n ? n * 1000 : null })} onDone={close} />
                      <span>KB</span>
                    </div>
                    <SnapSlider
                      label="Largest file size" says={most === null ? 'Any size' : `Under ${sayBytes(most)}`} min={0} max={ANY} step={0.5} stops={WEIGHT_STOPS}
                      value={most === null ? ANY : toRule(most) * RULE} onChange={(v) => bench.change({ most: v > RULE ? null : fromRule(v / RULE) })}
                    />
                    <div className={styles.stops}>
                      {WEIGHTS.map((w) => <button key={w} type="button" aria-pressed={most === w} onClick={() => bench.change({ most: w })}>{sayBytes(w).replace('.0', '')}</button>)}
                      <button type="button" aria-pressed={most === null} onClick={() => bench.change({ most: null })}>Any</button>
                    </div>
                  </>
                )}
              </Word>
              {many && most !== null ? ' each.' : '.'}
            </div>
          )}
          {sample && phase === 'open' ? (
            <button type="button" className={styles.go} onClick={choose}>Choose images</button>
          ) : lost && !many ? (
            <button type="button" className={styles.go} onClick={choose}>Choose another</button>
          ) : (
            <button type="button" className={styles.go} onClick={() => void (converted ? save() : bench.convert())} disabled={!good.length || phase === 'converting' || (!many && !item?.own)}>{label}</button>
          )}
        </div>
      </div>

      <div className={styles.below}>
        <p className={notice ? styles.notice : undefined} role="status">{notice ?? (lost ? short(item!.file.name) : last.current.text || 'Measuring')}</p>
        {(!sample || cropped || phase === 'open') && (
          <p className={styles.choices}>
            {cropped && <button type="button" className="text-button" onClick={() => (item?.crop && !many ? bench.crop(item.id, null) : bench.cropAll(null))}>Undo the crop</button>}
            {sample && !cropped && phase === 'open' && <button type="button" className="text-button" onClick={() => void bench.convert()}>Convert the train picture</button>}
            {!sample && <button type="button" className="text-button" onClick={choose}>Add images</button>}
            {!sample && <button type="button" className="text-button" onClick={() => bench.clear()}>Start over</button>}
          </p>
        )}
      </div>
      <input ref={input} type="file" hidden multiple accept="image/*" onChange={(e) => {
        bench.add([...(e.target.files ?? [])]);
        e.target.value = '';
      }} />
    </section>
  );
}
