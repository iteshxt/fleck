'use client';

import { useEffect, useRef, useState } from 'react';
import { findScreen, removeScreen } from '@/engine/cutout/key';
import { Mark } from '../mark';
import look from '../video-section.module.css';
import { Band } from './band';
import styles from './band.module.css';

const WIDTH = 1120;
const HEIGHT = 700;

/** The tool's own green screen removal, live on an example picture. */
export function ScreenBand() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const source = useRef<{ picture: Uint8ClampedArray; without: Uint8ClampedArray } | null>(null);
  const [amount, setAmount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let gone = false;
    const seen = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      seen.disconnect();
      const img = new Image();
      img.src = '/green-screen.jpg';
      void img.decode().then(() => {
        if (gone) return;
        const ctx = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT }).getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, WIDTH, HEIGHT);
        const picture = ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
        const key = findScreen(picture, WIDTH, HEIGHT);
        if (!key) return;
        const without = new Uint8ClampedArray(picture);
        removeScreen(without, key, 0.4);
        source.current = { picture, without };
        setLoaded(true);
      }).catch(() => {});
    }, { rootMargin: '600px' });
    seen.observe(canvas.current!);
    return () => {
      gone = true;
      seen.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!source.current) return;
    // As much of the green as the slider says, from none to all
    const { picture, without } = source.current;
    const out = new ImageData(WIDTH, HEIGHT);
    for (let i = 0; i < picture.length; i++) out.data[i] = picture[i]! + (without[i]! - picture[i]!) * (amount / 100);
    canvas.current!.getContext('2d')!.putImageData(out, 0, 0);
  }, [amount, loaded]);

  return (
    <Band
      title="Green screens don’t need AI"
      lead="Fleck measures how green every pixel is and takes exactly that much away. It works for blue screens too, and for whole videos with their sound."
      picture={<div className={styles.picture} data-clear="true" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}><canvas ref={canvas} width={WIDTH} height={HEIGHT} role="img" aria-label="An apple in front of a green screen. The green fades as it is taken away." /></div>}
    >
      <Mark className={look.mark} progress={amount / 100} />
      <div className={styles.slide}>
        <label htmlFor="green">{amount ? `Green taken away: ${amount}%` : 'Pull to take the green away'}</label>
        <input id="green" type="range" min="0" max="100" value={amount} onChange={(e) => setAmount(+e.target.value)} />
      </div>
    </Band>
  );
}
