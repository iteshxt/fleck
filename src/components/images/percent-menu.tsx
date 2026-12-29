'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { NumberField } from './number-field';
import styles from './percent-menu.module.css';

const SMALLER = [90, 75, 50, 25];
const LARGER = [150, 200, 300, 400];

interface Props {
  /** Null when the picture is cropped, so no single percentage fits */
  value: number | null;
  most: number;
  onChange: (percent: number) => void;
}

/** A card with common percentages, and a field for any other. */
export function PercentMenu({ value, most, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const now = value === null ? null : Math.round(value);

  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    (card.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? card.current)?.focus({ preventScroll: true });
    // On a phone the card can stick out at the top
    card.current?.scrollIntoView({ block: 'nearest' });
    const outside = (e: Event) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  const keys = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
    const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const stops = [...card.current!.querySelectorAll<HTMLElement>('input, button:enabled')];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    stops[(at + by + stops.length) % stops.length]?.focus();
  };
  const option = (percent: number, text = `${percent}%`) => (
    <button key={percent} type="button" aria-pressed={now === percent} disabled={percent > most} onClick={() => {
      onChange(percent);
      close();
    }}>{text}</button>
  );

  return (
    <div ref={root} className={styles.menu} onKeyDown={keys}>
      <button ref={button} type="button" className={styles.open} aria-haspopup="dialog" aria-expanded={open} aria-label={`Percent of the original: ${now === null ? 'cropped' : `${now}%`}`} onClick={() => setOpen(!open)}>
        {now === null ? 'Crop' : `${now}%`}
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M6 2.5 10.5 9h-9Z" fill="currentColor" /></svg>
      </button>
      {open && (
        <div ref={card} className={styles.card} role="dialog" aria-label="Percent of the original" tabIndex={-1}>
          <div className={styles.columns}>
            <div role="group" aria-labelledby="smaller"><p id="smaller">Smaller</p>{SMALLER.map((p) => option(p))}</div>
            <div role="group" aria-labelledby="larger"><p id="larger">Larger</p>{LARGER.map((p) => option(p))}</div>
          </div>
          {option(100, 'Original size')}
          <div className={styles.custom}>
            <span>Custom</span>
            <NumberField label="Custom percentage" value={now} most={most} onChange={(n) => n && onChange(n)} onDone={close} />
            <span>%</span>
          </div>
        </div>
      )}
    </div>
  );
}
