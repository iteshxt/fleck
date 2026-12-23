'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type DragEvent } from 'react';
import { queue, type Job } from '@/lib/jobs';
import { isHandheld } from '@/lib/limits';
import { cleanName, saveBlob, zipFiles } from '@/lib/save';
import { sayTimeLeft } from '@/lib/time-left';
import { howFar } from '@/lib/words';
import { JobRow } from './job-row';
import { Mark } from './mark';
import { Stage, type View } from './stage';
import styles from './tool.module.css';

const SAMPLE: View = {
  key: 'sample', kind: 'image', original: '/cat.webp', clean: '/cat-clean.webp', width: 1344, height: 756,
  box: { x: 1264, y: 676, width: 48, height: 48 }, fill: true, alt: 'A drawing of an orange cat riding a green bicycle through a French town',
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
  const [over, setOver] = useState(false);
  const [handheld, setHandheld] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [original, setOriginal] = useState<{ id: number; url: string } | null>(null);
  const [clean, setClean] = useState<{ id: number; url: string } | null>(null);
  const [zipping, setZipping] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const busy = jobs.some((j) => j.status === 'waiting' || j.status === 'working');
  const ready = jobs.filter((j) => j.outcome);
  const video = jobs.some((j) => j.kind === 'video' && j.status === 'working');
  const shown = jobs.find((j) => j.id === picked && j.outcome) ?? ready[0];
  const outcome = shown?.outcome ?? null;
  // The large picture: a finished file, else the one being worked on
  const subject = shown ?? jobs.find((j) => j.status === 'working');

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
    if (!shown || !outcome) return;
    const url = URL.createObjectURL(outcome.blob);
    setClean({ id: shown.id, url });
    if (innerWidth <= 860) stage.current?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return () => {
      URL.revokeObjectURL(url);
      setClean(null);
    };
  }, [shown?.id, outcome]);

  const view = useMemo<View>(() => {
    if (!subject || original?.id !== subject.id) return SAMPLE;
    const done = clean?.id === subject.id ? outcome : null;
    return {
      key: String(subject.id), kind: subject.kind, original: original.url, clean: done && clean!.url, width: done?.width ?? 1, height: done?.height ?? 1, box: done?.box ?? null,
      alt: `${subject.file.name}, ${done ? 'cleaned' : 'being cleaned'}`,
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
  };
  const saveAll = async () => {
    setZipping(true);
    try {
      saveBlob(await zipFiles(ready.map((j) => ({ name: cleanName(j.file.name, j.outcome!.blob.type), blob: j.outcome!.blob }))), 'fleck-images.zip');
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

  const working = jobs.length > 0;
  const many = jobs.length > 1;
  const progress = working ? jobs.reduce((sum, j) => sum + (j.status === 'failed' ? 1 : howFar(j)), 0) / jobs.length : 0.5;
  const row = (j: Job) => <JobRow key={j.id} job={j} handheld={handheld} shown={j.id === shown?.id} onShow={() => setPicked(j.id)} onCancel={() => queue.cancel(j.id)} />;
  const choose = () => input.current?.click();

  return (
    <section className={styles.hero} data-over={over} data-working={working} data-many={many} {...drag}>
      <Mark className={styles.backdrop} dots={120} progress={progress} />
      <div className={styles.words}>
        <h1>Take the Gemini logo off your pictures</h1>
        <p className="lead">For images and videos you made with Gemini. Fleck removes the visible logo and clears the hidden file data, right on your device. Nothing is uploaded.</p>
      </div>

      <div className={styles.bench}>
        <div ref={stage} className={styles.frame}>
          <Stage view={view} delay={view === SAMPLE ? 1500 : 250} />
          {many && <ul className={styles.list}>{jobs.map(row)}</ul>}
          <p className={styles.drophere} aria-hidden="true">Let go to clean</p>
        </div>
        <div className={styles.dock}>
          {!working && (
            <>
              <button type="button" className={styles.pick} onClick={choose}>Choose files</button>
              <p><span className={styles.mouse}>or drop them here. </span>Up to 20 images, or one video.</p>
            </>
          )}
          {working && !many && <ul className={styles.single}>{jobs.map(row)}</ul>}
          {many && (
            <>
              <p className={styles.set}>{saySet(jobs)}</p>
              {!busy && ready.length > 1 && <button type="button" className={styles.pick} disabled={zipping} onClick={saveAll}>{zipping ? 'Packing the zip' : 'Download all'}</button>}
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
        {working ? (
          <button type="button" className="text-button" onClick={choose}>Choose other files</button>
        ) : (
          <p className="small">Nothing to hand? <button type="button" className="text-button" onClick={trySample}>Clean the cat picture</button></p>
        )}
        <p className="hidden-text" role="status">{busy ? 'Cleaning your files' : ready.length ? `${ready.length} ${ready.length === 1 ? 'file is' : 'files are'} ready to download` : ''}</p>
      </div>
    </section>
  );
}
