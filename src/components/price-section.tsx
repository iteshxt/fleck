'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './price-section.module.css';

const REPLIES = [
  'Nice try. Still $0.',
  'Very generous. We don’t have a till.',
  'It runs on your computer. You’d be paying yourself.',
  'No card box to put that in. Sorry.',
  'Okay, stop. It’s free.',
];

/** Name your price. It always rolls back to $0. */
export function PriceSection() {
  const [price, setPrice] = useState(0);
  const [words, setWords] = useState('Drag it as high as you like.');
  const turn = useRef(0);
  const frame = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const offer = (value: number) => {
    cancelAnimationFrame(frame.current);
    setPrice(value);
    if (value) setWords(`Really? $${value}?`);
  };
  const rollBack = () => {
    const from = +input.current!.value;
    if (!from) return;
    const reply = REPLIES[turn.current++ % REPLIES.length]!;
    const start = performance.now();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    cancelAnimationFrame(frame.current);
    const step = (now: number) => {
      const t = still ? 1 : Math.min(1, Math.max(0, now - start) / 650);
      setPrice(Math.round(from * (1 - t) ** 3));
      if (t < 1) frame.current = requestAnimationFrame(step);
      else setWords(reply);
    };
    frame.current = requestAnimationFrame(step);
  };

  return (
    <section id="price" className={styles.section}>
      <div className={styles.panel}>
        <h2>We tried to charge you</h2>
        <div className={styles.amount} aria-hidden="true"><small>$</small>{price}</div>
        <div className={styles.slider}>
          <p>Go on, name your price.</p>
          <input ref={input} type="range" min="0" max="99" value={price} aria-label="Name your price in dollars" aria-valuetext={`$${price}`} onChange={(e) => offer(+e.target.value)} onPointerUp={rollBack} onKeyUp={rollBack} onBlur={rollBack} />
          <p className={styles.words} role="status">{words}</p>
        </div>
      </div>
    </section>
  );
}
