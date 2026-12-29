'use client';

import { useRef } from 'react';
import { detent } from '@/lib/fit';
import { tick } from '@/lib/tick';
import styles from './snap-slider.module.css';

interface Props {
  label: string;
  says: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** Where the slider catches */
  stops: readonly number[];
  onChange: (value: number) => void;
}

/** A slider with a catch at each of its marks. Arrow keys go past them step by step. */
export function SnapSlider({ label, says, min, max, step, value, stops, onChange }: Props) {
  const held = useRef(false);
  const last = useRef(value);
  const span = max - min;

  const change = (raw: number) => {
    const next = held.current ? detent(raw, stops, span * 0.018, span * 0.042) : raw;
    if (next !== last.current && stops.includes(next)) tick();
    last.current = next;
    onChange(next);
  };
  return (
    <div className={styles.slider}>
      {stops.map((s) => <i key={s} style={{ left: `calc(16px + (100% - 32px) * ${(s - min) / span})` }} data-on={Math.abs(s - value) < span * 0.002} />)}
      <input
        type="range" min={min} max={max} step={step} value={value} aria-label={label} aria-valuetext={says}
        onPointerDown={() => (held.current = true)} onPointerUp={() => (held.current = false)} onPointerCancel={() => (held.current = false)} onKeyDown={() => (held.current = false)}
        onChange={(e) => change(Number(e.target.value))}
      />
    </div>
  );
}
