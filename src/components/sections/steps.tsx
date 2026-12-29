'use client';

import { useState } from 'react';
import panel from '../how-it-works.module.css';
import styles from './steps.module.css';

interface Step {
  name: string;
  text: string;
  src: string;
  alt: string;
  /** Show the single pixels */
  pixels?: boolean;
}

/** A panel that explains a tool: words and steps on one side, and what the chosen step looks like on the other. */
export function Steps({ title, lead, tone, fit, first, steps }: { title: string; lead: string; tone: 'sand' | 'plum'; fit: 'contain' | 'cover'; first: number; steps: Step[] }) {
  const [at, setAt] = useState(first);
  return (
    <section id="how" className={panel.section}>
      <div className={panel.inner} data-tone={tone}>
        <div className={`${panel.lens} ${styles.view}`} data-fit={fit}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {steps.map((s, i) => <img key={s.name} src={s.src} alt={i === at ? s.alt : ''} loading="lazy" data-shown={i === at} data-pixels={s.pixels} />)}
        </div>
        <div className={panel.text}>
          <h2>{title}</h2>
          <p className="lead">{lead}</p>
          <div className={styles.steps} role="group" aria-label="Steps">
            {steps.map((s, i) => <button key={s.name} type="button" aria-pressed={i === at} onClick={() => setAt(i)}><i /><strong>{s.name}</strong><span>{s.text}</span></button>)}
          </div>
        </div>
      </div>
    </section>
  );
}
