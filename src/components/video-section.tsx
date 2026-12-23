'use client';

import { useEffect, useRef, useState } from 'react';
import { Mark } from './mark';
import styles from './video-section.module.css';

// Measured on our laptop in Chrome: 1.0 s to look for the logo, 2.3 s for 240 frames, 3.4 s in all
const FIND = 1000;
const CLEAN = 2300;
const SAVE = 300;
const FRAMES = 240;

type Run = { p: number; title: string; words: string };
const REST: Run = { p: 0.5, title: 'Example: a 10-second clip', words: 'Timings from our laptop, in Chrome' };

function at(ms: number): Run {
  if (ms < FIND) return { p: 0.04, title: 'Looking for the logo', words: 'Checking 24 frames' };
  if (ms < FIND + CLEAN) {
    const part = (ms - FIND) / CLEAN;
    return { p: 0.06 + part * 0.9, title: `Cleaning frame ${Math.round(part * FRAMES)} of ${FRAMES}`, words: `About ${Math.max(1, Math.ceil((CLEAN * (1 - part)) / 1000))} s left` };
  }
  if (ms < FIND + CLEAN + SAVE) return { p: 0.98, title: 'Saving your video', words: 'Adding the original sound back' };
  return { p: 1, title: 'Done in 3.4 s', words: 'Same length, same size in pixels, same sound' };
}

export function VideoSection() {
  const [run, setRun] = useState(REST);
  const [playing, setPlaying] = useState(false);
  const clip = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const id = setInterval(() => {
      const ms = performance.now() - start;
      setRun(at(ms));
      if (ms > FIND + CLEAN + SAVE) setPlaying(false);
    }, 60);
    return () => clearInterval(id);
  }, [playing]);

  // Plays only while on screen, and never by itself for people who asked for less motion
  useEffect(() => {
    const el = clip.current!;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.controls = true;
      return;
    }
    const seen = new IntersectionObserver(([e]) => (e?.isIntersecting ? void el.play().catch(() => {}) : el.pause()), { threshold: 0.25 });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <div className={styles.head}>
          <h2>Video works the same way, one frame at a time</h2>
          <p className="lead">Fleck cleans the logo area of every frame and keeps the original sound. You see which frame it’s on and how long is left.</p>
        </div>
        <video ref={clip} src="/room.mp4" poster="/room.jpg" width="1080" height="676" muted loop playsInline preload="none" aria-label="A slow pan across a dim living room. Partway through, the Gemini logo in the lower-right corner is wiped away." />
        <div className={styles.run}>
          <Mark className={styles.mark} progress={run.p} />
          <strong>{run.title}</strong>
          <span>{run.words}</span>
          <button type="button" className="text-button" disabled={playing} onClick={() => setPlaying(true)}>{run.p === 1 ? 'Play it again' : 'Play the progress'}</button>
        </div>
      </div>
    </section>
  );
}
