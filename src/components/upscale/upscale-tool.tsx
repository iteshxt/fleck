'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent } from 'react';
import { focusQuietly } from '@/lib/focus';
import { handOver } from '@/lib/hand-over';
import { cleanName, saveBlob } from '@/lib/save';
import { sayTimeLeft } from '@/lib/time-left';
import { saveUpscaled, upscale, upscaleLimits, type UpscaleState } from '@/lib/upscale';
import { Word } from '../images/word';
import { Compare, Example } from './compare';
import { Pixels } from './pixels';
import styles from './upscale-tool.module.css';

const size = (s: UpscaleState, times: number) => `${s.width * times} × ${s.height * times}`;

function sayProblem(s: UpscaleState): string {
  switch (s.problem) {
    case 'unreadable': return 'This file could not be opened. Try a JPG, PNG or WebP.';
    case 'too-big-file': return 'This file is too big for this device.';
    case 'large-already': return `This picture is already large: ${size(s, 1)}. The AI upscaler takes up to ${Math.floor(upscaleLimits().most / 1e6)} megapixels on this device.`;
    case 'no-model': return 'The model could not be loaded. Check your connection and try again.';
    case 'stopped': return 'Stopped.';
    default: return 'Something went wrong with this picture. Try it again.';
  }
}

export function UpscaleTool() {
  const s = useSyncExternalStore(upscale.subscribe, upscale.getSnapshot, upscale.getServerSnapshot);
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const { file, big, step, problem } = s;

  useEffect(() => upscale.warm(), []);
  useEffect(() => {
    const paste = (e: ClipboardEvent) => e.clipboardData?.files.length && upscale.add([...e.clipboardData.files]);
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

  const drag = {
    onDragEnter: () => setOver(true),
    onDragOver: (e: DragEvent) => e.preventDefault(),
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      upscale.add([...e.dataTransfer.files]);
    },
  };
  const choose = () => input.current?.click();
  const trySample = async () => upscale.add([new File([await (await fetch('/creation-small.jpg')).blob()], 'guinea-pig.jpg', { type: 'image/jpeg' })], true);
  const finished = async () => {
    const blob = await saveUpscaled(s);
    return new File([blob], cleanName(file!.name, blob.type), { type: blob.type });
  };
  const during = (job: () => Promise<void>) => async () => {
    setSaving(true);
    try {
      await job();
    } finally {
      setSaving(false);
    }
  };
  const download = during(async () => {
    const f = await finished();
    saveBlob(f, f.name);
  });
  const resize = during(async () => {
    handOver([await finished()], 'images');
    router.push('/images');
  });

  // The same choice before and after
  const sizes = (
    <Word name="Size" text={`${s.times} times larger`}>
      {(close) => (
        <div className={styles.options}>
          {([2, 4] as const).map((t) => (
            <button key={t} type="button" aria-pressed={s.times === t} disabled={t > s.most} onClick={() => {
              upscale.setTimes(t);
              close();
            }}>{t} times<small>{t > s.most ? 'Too large for this device' : size(s, t)}</small></button>
          ))}
        </div>
      )}
    </Word>
  );

  return (
    <section className={styles.tool} data-over={over} data-loaded={Boolean(file)} style={{ '--shape': s.width ? s.width / s.height : 16 / 9 } as CSSProperties} {...drag}>
      <Pixels className={styles.pixels} frame={frame} phase={big ? 'done' : step ? 'working' : 'waiting'} progress={big ? 1 : step === 'drawing' ? s.done : 0} />
      <div className={styles.words}>
        <h1>Make small pictures large</h1>
        <p className="lead">AI draws the detail that is missing. It all happens on your device.</p>
      </div>

      <div className={styles.bench}>
        <div ref={frame} className={styles.frame} data-clear={s.clear}>
          {!file ? <Example /> : big && s.url ? (
            <Compare key={s.id} before={s.url} after={big} width={s.width * s.times} height={s.height * s.times} spot={s.spot} label={file.name} />
          ) : s.url && problem !== 'unreadable' ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.url} alt={file.name} />
              {step === 'drawing' && (
                <svg className={styles.veil} viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
                  <mask id="undone"><rect width="1" height="1" fill="#fff" />{s.pieces.map((p) => <rect key={`${p.x},${p.y}`} x={p.x} y={p.y} width={p.width} height={p.height} />)}</mask>
                  <rect width="1" height="1" mask="url(#undone)" />
                </svg>
              )}
            </>
          ) : null}
          <p className={styles.drophere} aria-hidden="true">Let go to add</p>
        </div>

        <div className={styles.dock}>
          {!file ? (
            <>
              <button type="button" className={styles.go} onClick={choose}>Choose a picture</button>
              <p><span className={styles.mouse}>or drop it here. </span>Small and blurry ones gain the most.</p>
            </>
          ) : problem ? (
            <>
              <p className={styles.say}>{sayProblem(s)}</p>
              {problem === 'stopped' || problem === 'failed' || problem === 'no-model' ? <button type="button" className={styles.go} onClick={upscale.again}>Start again</button> : <button type="button" className={styles.go} onClick={choose}>Choose another</button>}
            </>
          ) : !s.width ? (
            <p className={styles.say}>Opening the picture</p>
          ) : s.waiting ? (
            <>
              <div className={styles.say}>{'Make it '}{sizes}.</div>
              <button type="button" className={styles.go} onClick={upscale.begin} ref={focusQuietly}>Upscale it</button>
            </>
          ) : !big ? (
            <>
              <p className={styles.say} role="status">{step === 'drawing' ? `Drawing the detail: ${Math.round(s.done * 100)}%` : s.done > 0 && s.done < 1 ? `Loading the model: ${Math.round(s.done * 100)}%` : 'Getting ready'}</p>
              <span className={styles.bar} style={{ '--done': s.done } as CSSProperties} />
              <button type="button" className="text-button" onClick={upscale.stop}>Stop</button>
            </>
          ) : (
            <>
              <div className={styles.say}>
                {'Make it '}
                {sizes}
                {', as a '}
                <Word name="Format" text={s.format === 'image/png' ? 'PNG' : 'JPG'}>
                  {(close) => (
                    <div className={styles.options}>
                      {([['image/png', 'PNG', 'Exact, but a large file'], ['image/jpeg', 'JPG', s.clear ? 'White behind it' : 'A much smaller file']] as const).map(([type, name, text]) => (
                        <button key={type} type="button" aria-pressed={s.format === type} onClick={() => {
                          upscale.setFormat(type);
                          close();
                        }}>{name}<small>{text}</small></button>
                      ))}
                    </div>
                  )}
                </Word>
                .
              </div>
              <button type="button" className={styles.go} onClick={download} disabled={saving}>{saving ? 'Saving' : 'Download'}</button>
            </>
          )}
        </div>
      </div>

      <div className={styles.below}>
        {s.notice && <p className={styles.notice} role="status">{s.notice}</p>}
        {!file ? (
          <p>Nothing to hand? <button type="button" className="text-button" onClick={trySample}>Sharpen the guinea pig</button></p>
        ) : step === 'drawing' && !big ? (
          <p>{s.left !== null ? `${sayTimeLeft(s.left)}. ` : ''}{s.by === 'processor' && 'This browser can’t use the graphics chip for it, so it takes longer.'}</p>
        ) : (
          <p className={styles.choices}>
            {(big || s.waiting) && <span>{size(s, 1)} becomes {size(s, s.times)}</span>}
            {big && <button type="button" className="text-button" disabled={saving} onClick={resize}>Resize or convert it</button>}
            {!step && <button type="button" className="text-button" onClick={choose}>Choose another picture</button>}
          </p>
        )}
      </div>
      <input ref={input} type="file" hidden accept="image/*" onChange={(e) => {
        upscale.add([...(e.target.files ?? [])]);
        e.target.value = '';
      }} />
    </section>
  );
}
