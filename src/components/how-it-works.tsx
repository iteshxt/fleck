'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './how-it-works.module.css';

const PEAK = 128 / 255; // the logo's strongest opacity
const CROP = 224;
const LOGO = 96;
const INSET = 64;

async function pixels(src: string, size: number): Promise<ImageData> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const ctx = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, size, size);
}

const say = (p: number) =>
  p === 0 ? 'Drag to take the white away.' : p < 48 ? 'Still there. Keep going.' : p <= 52 ? 'There it is. The wood is back.' : 'Too much. Now it’s darker than the table.';

/** The real subtraction on real pixels, with the visitor's hand on the dial. */
export function HowItWorks() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const source = useRef<{ picture: ImageData; mask: ImageData } | null>(null);
  const [amount, setAmount] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let gone = false;
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      seen.disconnect();
      void Promise.all([pixels('/wood.png', CROP), pixels('/logo-mask.png', LOGO)]).then(([picture, mask]) => {
        if (gone) return;
        source.current = { picture, mask };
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
    const { picture, mask } = source.current;
    const out = new ImageData(new Uint8ClampedArray(picture.data), CROP, CROP);
    for (let y = 0; y < LOGO; y++) {
      for (let x = 0; x < LOGO; x++) {
        const a = (mask.data[(y * LOGO + x) * 4]! / 255 / PEAK) * (amount / 100);
        if (!a) continue;
        const i = ((y + INSET) * CROP + x + INSET) * 4;
        for (let c = 0; c < 3; c++) out.data[i + c] = Math.round((picture.data[i + c]! - a * 255) / (1 - a));
      }
    }
    canvas.current!.getContext('2d')!.putImageData(out, 0, 0);
  }, [amount, loaded]);

  return (
    <section id="how" className={styles.section}>
      <div className={styles.inner}>
        <div className={styles.lens}>
          <canvas ref={canvas} width={CROP} height={CROP} role="img" aria-label="Close-up of a wooden table with the Gemini logo over it. The logo fades as white is taken away." />
        </div>
        <div className={styles.text}>
          <h2>It subtracts. <br />It doesn’t guess.</h2>
          <p className="lead">Gemini’s logo is a see-through layer of white, with the same shape and strength in every original image we tested. Take away exactly that much white and the wood underneath comes back. On an original download, nothing gets painted in.</p>
          <div className={styles.dial}>
            <label htmlFor="amount">White taken away: <output htmlFor="amount">{amount}%</output></label>
            <input id="amount" type="range" min="0" max="62" value={amount} onChange={(e) => setAmount(+e.target.value)} />
            <p className="small" role="status">{say(amount)}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
