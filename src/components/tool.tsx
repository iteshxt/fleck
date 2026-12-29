'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type DragEvent } from 'react';
import { focusQuietly } from '@/lib/focus';
import { handOver } from '@/lib/hand-over';
import { queue, type Job } from '@/lib/jobs';
import { isHandheld } from '@/lib/limits';
import { cleanName, saveBlob, zipFiles } from '@/lib/save';
import { sayTimeLeft } from '@/lib/time-left';
import { PREVIEWS } from '@/lib/previews';
import { howFar } from '@/lib/words';
import { DotField } from './dot-field';
import { HoldButton } from './hold-button';
import { JobRow } from './job-row';
import { Stage, type View } from './stage';
import styles from './tool.module.css';

const SAMPLE: View = {
  key: 'sample', kind: 'image', original: '/cat.webp', clean: '/cat-clean.webp', preview: PREVIEWS.cat, width: 1344, height: 756,
  box: { x: 1264, y: 676, width: 48, height: 48 }, fill: true, alt: 'A ginger cat riding a green bicycle through a park',
};

/** One line about a set of images: how many are done and roughly how long is left. */
function saySet(jobs: readonly Job[]): string {
  const finished = jobs.filter((j) => j.status === 'done' || j.status === 'failed');
  const done = jobs.filter((j) => j.status === 'done');
  if (finished.length === jobs.length) return `${done.length} of ${jobs.length} images ready`;
  const base = `${finished.length} of ${jobs.length} images finished`;
  if (done.length < 2) return base;
  const each = done.reduce((s, j) => s + j.took, 0) / done.length;
  const lanes = Math.max(1, jobs.filter((j) => j.status === 'working').length);
  return `${base}. ${sayTimeLeft((each * (jobs.length - finished.length)) / lanes)}`;
}

export function Tool() {
  const { jobs, notice } = useSyncExternalStore(queue.subscribe, queue.getSnapshot, queue.getServerSnapshot);
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [handheld, setHandheld] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [original, setOriginal] = useState<{ id: number; url: string } | null>(null);
  const [clean, setClean] = useState<{ id: number; url: string } | null>(null);
  const [zipping, setZipping] = useState(false);
  const [holding, setHolding] = useState(false);
  const [shape, setShape] = useState(16 / 9);
  const input = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const busy = jobs.some((j) => j.status === 'waiting' || j.status === 'working');
  const ready = jobs.filter((j) => j.outcome);
  const video = jobs.some((j) => j.kind === 'video' && j.status === 'working');
  // The large picture: the file the visitor picked, else the first one that is all right
  const subject = jobs.find((j) => j.id === picked) ?? jobs.find((j) => j.status !== 'failed');
  const outcome = subject?.outcome ?? null;

  useEffect(() => setHandheld(isHandheld()), []);

  useEffect(() => {
    if (!subject) return;
    const url = URL.createObjectURL(subject.file);
    setOriginal({ id: subject.id, url });
    return () => {
      URL.revokeObjectURL(url);
      setOriginal(null);
    };
  }, [subject?.id]);

  useEffect(() => {
    if (!subject || !outcome) return;
    const url = URL.createObjectURL(outcome.blob);
    setClean({ id: subject.id, url });
    if (innerWidth <= 860) stage.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return () => {
      URL.revokeObjectURL(url);
      setClean(null);
    };
  }, [subject?.id, outcome]);

  const view = useMemo<View>(() => {
    if (!subject || original?.id !== subject.id) return SAMPLE;
    const done = clean?.id === subject.id ? outcome : null;
    return {
      key: String(subject.id), kind: subject.kind, original: original.url, clean: done && clean!.url, width: done?.width ?? 1, height: done?.height ?? 1, box: done?.box ?? null,
      alt: `${subject.file.name}, ${done ? 'cleaned' : 'your original'}`,
    };
  }, [subject?.id, original, clean, outcome]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => queue.add([...(e.clipboardData?.files ?? [])]);
    // A file dropped beside the tool would otherwise replace the page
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

  useEffect(() => {
    if (!busy) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [busy]);

  // Phones pause pages when the screen turns off, which would stall a video
  useEffect(() => {
    if (!video || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let over = false;
    const take = async () => {
      if (document.hidden) return;
      const next = await navigator.wakeLock.request('screen').catch(() => undefined);
      if (over) void next?.release();
      else lock = next;
    };
    void take();
    document.addEventListener('visibilitychange', take);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [video]);

  const add = (files: FileList | null) => {
    setPicked(null);
    queue.add([...(files ?? [])]);
  };
  const trySample = async () => {
    const blob = await (await fetch(SAMPLE.original)).blob();
    setPicked(null);
    queue.add([new File([blob], 'cat.webp', { type: 'image/webp' })]);
    queue.start();
  };
  const saveAll = async () => {
    setZipping(true);
    try {
      saveBlob(await zipFiles(ready.map((j) => ({ name: cleanName(j.file.name, j.outcome!.blob.type), blob: j.outcome!.blob }))), 'images-fleck.zip');
    } finally {
      setZipping(false);
    }
  };
  const drag = {
    onDragEnter: () => setOver(true),
    onDragOver: (e: DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      add(e.dataTransfer.files);
    },
  };

  const loaded = jobs.length > 0;
  const many = jobs.length > 1;
  const waiting = jobs.filter((j) => j.status === 'ready');
  const started = jobs.some((j) => j.status !== 'ready' && j.problem === null);
  const progress = started ? jobs.reduce((sum, j) => sum + (j.status === 'failed' ? 1 : howFar(j)), 0) / jobs.length : 0;
  const row = (j: Job) => (
    <JobRow
      key={j.id} job={j} handheld={handheld} shown={j.id === subject?.id}
      onShow={() => setPicked(j.id)} onCancel={() => queue.cancel(j.id)} onRemove={many ? () => queue.remove(j.id) : undefined}
    />
  );
  const choose = () => input.current?.click();
  const start = () => queue.start();
  // Clean pictures can go straight on to the image tool
  const pictures = ready.filter((j) => j.kind === 'image');
  const resize = () => {
    handOver(pictures.map((j) => new File([j.outcome!.blob], cleanName(j.file.name, j.outcome!.blob.type), { type: j.outcome!.blob.type })), 'images');
    router.push('/images');
  };
  const comparing = view.clean && view.box;

  return (
    <section className={styles.hero} data-over={over} data-loaded={loaded} data-many={many} style={{ '--shape': shape } as CSSProperties} {...drag}>
      <DotField className={styles.dots} progress={progress} stirred={over} />
      <div className={styles.words}>
        <h1>Take the Gemini logo off your pictures</h1>
        <p className="lead">For images and videos you made with Gemini. Fleck removes the visible logo and clears the hidden file data, right on your device. Nothing is uploaded.</p>
      </div>

      <div className={styles.bench}>
        <div ref={stage} className={styles.frame}>
          <Stage view={view} delay={view === SAMPLE ? 1500 : 250} holding={holding} onShape={loaded ? setShape : undefined} />
          {many && <ul className={styles.list}>{jobs.map(row)}</ul>}
          {!loaded && <HoldButton className={styles.hold} holding={holding} onHold={setHolding} />}
          <p className={styles.drophere} aria-hidden="true">Let go to add</p>
        </div>
        <div className={styles.dock}>
          {!loaded && (
            <>
              <button type="button" className={styles.pick} onClick={choose}>Choose files</button>
              <p><span className={styles.mouse}>or drop them here. </span>Up to 20 images, or one video.</p>
            </>
          )}
          {loaded && !many && (
            <>
              <ul className={styles.single}>{jobs.map(row)}</ul>
              {waiting.length > 0 && <button type="button" className={styles.pick} onClick={start} ref={focusQuietly}>Clean it</button>}
            </>
          )}
          {many && (
            <>
              <p className={styles.set}>{started ? saySet(jobs) : `${waiting.length} ${waiting.length === 1 ? 'image' : 'images'} ready to clean`}</p>
              {waiting.length > 0 && <button type="button" className={styles.pick} onClick={start} ref={focusQuietly}>{waiting.length === 1 ? 'Clean it' : `Clean all ${waiting.length}`}</button>}
              {!waiting.length && !busy && ready.length > 1 && <button type="button" className={styles.pick} disabled={zipping} onClick={saveAll}>{zipping ? 'Packing the zip' : 'Download all'}</button>}
            </>
          )}
        </div>
        <input ref={input} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime" onChange={(e) => {
          add(e.target.files);
          e.target.value = '';
        }} />
      </div>

      <div className={styles.below}>
        {notice && <p className={styles.notice} role="status">{notice}</p>}
        {video && handheld && <p className="small">Keep this page open until it’s done.</p>}
        {loaded ? (
          <p className={styles.choices}>
            {comparing && <HoldButton className="text-button" holding={holding} onHold={setHolding} />}
            {!busy && pictures.length > 0 && <button type="button" className="text-button" onClick={resize}>{pictures.length === 1 ? 'Resize or convert it' : 'Resize or convert them'}</button>}
            <button type="button" className="text-button" onClick={choose}>Choose other files</button>
          </p>
        ) : (
          <p className="small">Nothing to hand? <button type="button" className="text-button" onClick={trySample}>Clean the cat picture</button></p>
        )}
        <p className="hidden-text" role="status">{busy ? 'Cleaning your files' : ready.length ? `${ready.length} ${ready.length === 1 ? 'file is' : 'files are'} ready to download` : waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'file' : 'files'} chosen. Press the clean button to start.` : ''}</p>
      </div>
    </section>
  );
}
