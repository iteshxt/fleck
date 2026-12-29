'use client';

import { useEffect, useState } from 'react';
import { cutUp } from '@/engine/upscale/pieces';
import { Mark } from '../mark';
import look from '../video-section.module.css';
import { Band } from './band';
import styles from './band.module.css';

// Measured on our laptop in Chrome with a picture of 1344 × 756 pixels: 5.5 s with the graphics chip, 51 s without
const TAKES = 5500;
const [WIDTH, HEIGHT] = [1344, 756];
const PIECES = cutUp(WIDTH, HEIGHT, 320);

export function ChipBand() {
  const [ms, setMs] = useState<number | null>(null);
  const playing = ms !== null && ms < TAKES;
  const start = () => setMs(0);
  useEffect(() => {
    if (!playing) return;
    const from = performance.now() - ms;
    const id = setInterval(() => setMs(performance.now() - from), 60);
    return () => clearInterval(id);
    // One timer for a whole run
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  const done = ms === null ? 0 : Math.min(1, ms / TAKES);
  const pieces = Math.floor(done * PIECES.length);
  return (
    <Band
      title="Your own graphics chip does the drawing"
      lead="The picture is drawn piece by piece on your device. Where a browser can’t use the chip, the processor takes over. That takes longer, but it works."
      picture={
        <div className={styles.picture}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/creation-large.webp" alt="The guinea pig and the painting, uncovered piece by piece" loading="lazy" />
          {playing && (
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
              {PIECES.slice(pieces).map(({ keep: k }) => <rect key={`${k.x} ${k.y}`} {...k} />)}
            </svg>
          )}
        </div>
      }
    >
      <Mark className={look.mark} progress={ms === null ? 0.5 : 0.04 + done * 0.96} />
      <strong>{ms === null ? 'Example: 1344 × 756 pixels' : playing ? `Drawing piece ${pieces + 1} of ${PIECES.length}` : 'Done in 5.5 s'}</strong>
      <span>{ms === null ? 'Timed on our laptop' : playing ? `About ${Math.max(1, Math.ceil((TAKES - ms) / 1000))} s left` : 'It took 51 s without the graphics chip'}</span>
      <button type="button" className={look.play} disabled={playing} onClick={start}>{ms !== null && !playing ? 'Play again' : 'Play'}</button>
    </Band>
  );
}
