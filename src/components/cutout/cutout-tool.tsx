'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent } from 'react';
import { cutout, type CutoutProblem, type CutoutState } from '@/lib/cutout';
import { focusQuietly } from '@/lib/focus';
import { handOver } from '@/lib/hand-over';
import { PREVIEWS } from '@/lib/previews';
import { cleanName, saveBlob } from '@/lib/save';
import type { Outline } from '@/workers/cutout.worker';
import { HoldButton } from '../hold-button';
import { Word } from '../images/word';
import { SoftImage } from '../soft-image';
import { CutCanvas, save, type Brush, type Stroke } from './canvas';
import { Contours } from './contours';
import styles from './cutout-tool.module.css';

const PROBLEMS: Record<CutoutProblem, string> = {
  unreadable: 'This file could not be opened. Try a JPG, PNG or WebP.',
  'too-large': 'This picture has too many pixels for this device. Make it smaller with the image tool first.',
  'too-big-file': 'This file is too big for this device.',
  'too-long': 'This video is too long for this device.',
  nothing: 'No clear subject found. Pictures with one main thing in front work best.',
  'no-model': 'The cut-out model could not be loaded. Check your connection and try again.',
  'no-video': 'This browser can’t open or save this video. Chrome on a computer works best.',
  'no-screen': 'No green or blue screen found. Click the screen colour in the picture, or choose another video.',
  failed: 'Something went wrong with this file. Try it again.',
};
const COLOURS: [string, string][] = [['#ffffff', 'white'], ['#000000', 'black'], ['#f0561d', 'orange'], ['#f4c95d', 'yellow'], ['#0f4256', 'blue'], ['#e5ecf0', 'pale grey']];
const hex = (key: readonly number[]) => `#${key.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

function sayStep(s: CutoutState): string {
  switch (s.step) {
    case 'loading': return s.done < 1 ? `Loading the cut-out model: ${Math.round(s.done * 100)}%` : 'Starting the model';
    case 'looking': return s.video ? 'Opening the video' : 'Looking for the subject';
    case 'closer': return 'Taking a closer look';
    case 'edges': return 'Following the edges';
    case 'filming': return `Making the video: ${Math.round(s.done * 100)}%`;
    default: return '';
  }
}

/** The sample's outline, read from its cut-out. */
function useSampleOutline(): Outline | null {
  const [outline, setOutline] = useState<Outline | null>(null);
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const [w, h] = [120, 120];
      const ctx = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);
      const { data } = ctx.getImageData(0, 0, w, h);
      setOutline({ data: Float32Array.from({ length: w * h }, (_, i) => data[i * 4 + 3]! / 255), width: w, height: h });
    };
    img.src = '/apple-cutout.webp';
  }, []);
  return outline;
}

export function CutoutTool() {
  const s = useSyncExternalStore(cutout.subscribe, cutout.getSnapshot, cutout.getServerSnapshot);
  const router = useRouter();
  const sample = useSampleOutline();
  const [over, setOver] = useState(false);
  const [holding, setHolding] = useState(false);
  const [picking, setPicking] = useState(false);
  const [brush, setBrush] = useState<Brush | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [saving, setSaving] = useState(false);
  const [film, setFilm] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const picture = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const { file, cut, behind, step, problem } = s;
  const busy = step !== null;
  // The example is a square picture
  const shape = s.width ? s.width / s.height : file ? 16 / 9 : 1;
  const wantsColour = picking || problem === 'no-screen';

  // Strokes and modes belong to one picture
  useEffect(() => {
    setStrokes([]);
    setBrush(null);
    setPicking(false);
    setHolding(false);
  }, [s.id, s.how]);
  const fixing = brush !== null;
  useEffect(() => {
    if (!fixing) return;
    const undo = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      setStrokes((all) => all.slice(0, -1));
    };
    addEventListener('keydown', undo);
    return () => removeEventListener('keydown', undo);
  }, [fixing]);
  useEffect(() => cutout.warm(), []);
  useEffect(() => {
    if (!s.film) return setFilm(null);
    const url = URL.createObjectURL(s.film);
    setFilm(url);
    return () => URL.revokeObjectURL(url);
  }, [s.film]);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => e.clipboardData?.files.length && cutout.add([...e.clipboardData.files]);
    const block = (e: Event) => e.preventDefault();
    addEventListener('paste', paste);
    addEventListener('dragover', block);
    addEventListener('drop', block);
    return () => {
      removeEventListener('paste', paste);
      removeEventListener('dragover', block);
      removeEventListener('drop', block);
    };
  }, []);
  useEffect(() => {
    if (step !== 'filming') return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [step]);

  const drag = {
    onDragEnter: () => setOver(true),
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      cutout.add([...e.dataTransfer.files]);
    },
  };
  const choose = () => input.current?.click();
  const trySample = async () => cutout.add([new File([await (await fetch('/apple.webp')).blob()], 'apple.webp', { type: 'image/webp' })], true);
  const finished = async () => {
    const blob = await save(cut!, strokes, behind);
    return new File([blob], cleanName(file!.name, blob.type), { type: blob.type });
  };
  const download = async () => {
    setSaving(true);
    try {
      const f = await finished();
      saveBlob(f, f.name);
    } finally {
      setSaving(false);
    }
  };
  const resize = async () => {
    handOver([await finished()], 'images');
    router.push('/images');
  };
  const setPicture = async (f: File | undefined) => {
    const bitmap = f && (await createImageBitmap(f).catch(() => null));
    if (bitmap) cutout.setBehind({ kind: 'picture', picture: bitmap, name: f.name });
  };

  const named = behind.kind === 'colour' ? (COLOURS.find(([c]) => c === behind.colour)?.[1] ?? 'your colour') : behind.kind === 'picture' ? 'a picture' : 'clear';
  const ready = Boolean(cut) && (!problem || problem === 'no-screen');

  return (
    <section className={styles.tool} data-over={over} data-loaded={Boolean(file)} style={{ '--shape': shape } as CSSProperties} {...drag}>
      <Contours className={styles.contours} outline={file ? (cut?.outline ?? null) : sample} frame={frame} phase={busy ? 'working' : cut && !problem ? 'done' : 'waiting'} />
      <div className={styles.words}>
        <h1>Remove the background</h1>
        <p className="lead">From pictures, and from green screen videos. It all happens on your device.</p>
      </div>

      <div className={styles.bench}>
        <div ref={frame} className={styles.frame} data-clear={file ? ready && !holding : true}>
          {!file && (
            <>
              <SoftImage className={styles.cut} src="/apple-cutout.webp" preview={PREVIEWS.appleCutout} clear width="620" height="620" fetchPriority="high" alt="A red apple, cut out of its picture" />
              <div className={styles.sky} data-shown={holding}><SoftImage src="/apple.webp" preview={PREVIEWS.apple} width="620" height="620" fetchPriority="high" alt="" /></div>
              <HoldButton className={styles.hold} holding={holding} onHold={setHolding} />
            </>
          )}
          {file && film && <video key={film} className={styles.film} src={film} autoPlay loop muted playsInline controls aria-label="The finished video" />}
          {file && !film && (
            <>
              {cut && !holding ? (
                <CutCanvas
                  cut={cut} strokes={strokes} behind={behind} brush={brush} onStroke={(x) => setStrokes((all) => [...all, x])} label={`${file.name} without its background`}
                  onPick={wantsColour ? (c) => {
                    setPicking(false);
                    cutout.setKey(c);
                  } : null}
                />
              ) : s.url && !s.video ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.url} alt={file.name} />
              ) : s.url ? (
                <video src={s.url} muted playsInline preload="auto" aria-label={file.name} onLoadedMetadata={(e) => void (e.currentTarget.currentTime = Math.min(1, e.currentTarget.duration / 2))} />
              ) : null}
              {busy && step !== 'filming' && !cut && <i className={styles.scan} />}
            </>
          )}
          <p className={styles.drophere} aria-hidden="true">Let go to add</p>
        </div>

        <div className={styles.dock}>
          {!file ? (
            <>
              <button type="button" className={styles.go} onClick={choose}>Choose a file</button>
              <p><span className={styles.mouse}>or drop it here. </span>A picture, or a green screen video.</p>
            </>
          ) : problem && !ready ? (
            <>
              <p className={styles.say}>{PROBLEMS[problem]}</p>
              <button type="button" className={styles.go} onClick={choose}>Choose another</button>
            </>
          ) : s.waiting ? (
            <>
              <p className={styles.say}>{s.how === 'screen' ? 'There is a screen behind it, so this goes without AI.' : 'The subject stays, everything else goes.'}</p>
              <button type="button" className={styles.go} onClick={cutout.begin} ref={focusQuietly}>{s.how === 'screen' ? 'Remove the screen' : 'Remove the background'}</button>
            </>
          ) : !cut || step === 'filming' ? (
            <>
              <p className={styles.say} role="status">{sayStep(s)}</p>
              <span className={styles.bar} style={{ '--done': step === 'loading' || step === 'filming' ? s.done : 0 } as CSSProperties} data-known={step === 'loading' || step === 'filming'} />
              {step === 'filming' && <button type="button" className="text-button" onClick={cutout.stop}>Cancel</button>}
            </>
          ) : brush ? (
            <>
              <div className={styles.modes} role="group" aria-label="What the pointer does">
                {([['back', 'Bring back'], ['erase', 'Erase'], ['move', 'Move']] as const).map(([mode, name]) => <button key={mode} type="button" aria-pressed={brush.mode === mode} onClick={() => setBrush({ ...brush, mode })}>{name}</button>)}
              </div>
              <label className={styles.size}>Brush size<input type="range" min={8} max={140} disabled={brush.mode === 'move'} value={brush.size} onChange={(e) => setBrush({ ...brush, size: Number(e.target.value) })} /></label>
              <button type="button" className="text-button" disabled={!strokes.length} onClick={() => setStrokes((all) => all.slice(0, -1))}>Undo</button>
              <button type="button" className={styles.go} onClick={() => setBrush(null)}>Done</button>
            </>
          ) : (
            <>
              <div className={styles.say}>
                {'Take away '}
                <Word name="What to take away" text={s.how === 'screen' ? 'the screen' : 'the background'}>
                  {(close) => (
                    <>
                      {!s.video && (
                        <div className={styles.options}>
                          <button type="button" aria-pressed={s.how === 'subject'} onClick={() => {
                            cutout.setHow('subject');
                            close();
                          }}>The background<small>Finds what matters</small></button>
                          <button type="button" aria-pressed={s.how === 'screen'} onClick={() => cutout.setHow('screen')}>The screen<small>One green or blue</small></button>
                        </div>
                      )}
                      {s.how === 'screen' && s.key && (
                        <>
                          <p className={styles.sub}>Screen colour</p>
                          <div className={styles.row}>
                            <i style={{ background: hex(s.key) }} />
                            <button type="button" onClick={() => {
                              setPicking(true);
                              close();
                            }}>Pick it from the picture</button>
                          </div>
                          <label className={styles.sub} htmlFor="strength">How much to take away</label>
                          <input id="strength" type="range" min={0} max={1} step={0.02} value={s.strength} onChange={(e) => cutout.setStrength(Number(e.target.value))} />
                        </>
                      )}
                    </>
                  )}
                </Word>
                {behind.kind === 'clear' ? ', leave it ' : behind.kind === 'colour' ? ', make it ' : ', put '}
                <Word name="What goes behind" text={named}>
                  {() => (
                    <>
                      <div className={styles.options}>
                        <button type="button" aria-pressed={behind.kind === 'clear'} onClick={() => cutout.setBehind({ kind: 'clear' })}>Clear<small>{s.video ? 'Saves a WebM' : 'Saves a PNG'}</small></button>
                        <button type="button" aria-pressed={behind.kind === 'picture'} onClick={() => picture.current?.click()}>A picture<small>Your own</small></button>
                      </div>
                      <p className={styles.sub}>Or a colour</p>
                      <div className={styles.swatches}>
                        {COLOURS.map(([c, name]) => <button key={c} type="button" aria-label={name} aria-pressed={behind.kind === 'colour' && behind.colour === c} style={{ background: c }} onClick={() => cutout.setBehind({ kind: 'colour', colour: c })} />)}
                        <input type="color" aria-label="Another colour" value={behind.kind === 'colour' ? behind.colour : '#33664f'} onChange={(e) => cutout.setBehind({ kind: 'colour', colour: e.target.value })} />
                      </div>
                    </>
                  )}
                </Word>
                {behind.kind === 'picture' ? ' behind.' : '.'}
              </div>
              {s.video ? (
                s.film ? <button type="button" className={styles.go} onClick={() => saveBlob(s.film!, cleanName(file.name, s.film!.type))}>Download</button> : <button type="button" className={styles.go} onClick={cutout.film} disabled={busy}>Make the video</button>
              ) : (
                <button type="button" className={styles.go} onClick={download} disabled={busy || saving}>Download</button>
              )}
            </>
          )}
        </div>
      </div>

      <div className={styles.below}>
        {(s.notice || (wantsColour && cut)) && <p className={styles.notice} role="status">{wantsColour && cut ? (problem === 'no-screen' ? PROBLEMS['no-screen'] : 'Click the screen colour in the picture.') : s.notice}</p>}
        {!file ? (
          <p>Nothing to hand? <button type="button" className="text-button" onClick={trySample}>Cut out the apple</button></p>
        ) : (
          <p className={styles.choices}>
            {ready && !film && !brush && step !== 'filming' && <HoldButton className="text-button" holding={holding} onHold={setHolding} />}
            {ready && !s.video && !brush && <button type="button" className="text-button" onClick={() => setBrush({ mode: 'back', size: 46 })}>Fix by hand</button>}
            {ready && !s.video && !brush && <button type="button" className="text-button" onClick={() => void resize()}>Resize or convert it</button>}
            {film && <button type="button" className="text-button" onClick={() => cutout.setBehind(behind)}>Change something</button>}
            {!brush && <button type="button" className="text-button" onClick={choose}>Choose another file</button>}
          </p>
        )}
      </div>
      <input ref={input} type="file" hidden accept="image/*,video/mp4,video/quicktime,video/webm" onChange={(e) => {
        cutout.add([...(e.target.files ?? [])]);
        e.target.value = '';
      }} />
      <input ref={picture} type="file" hidden accept="image/*" data-behind onChange={(e) => {
        void setPicture(e.target.files?.[0]);
        e.target.value = '';
      }} />
    </section>
  );
}
