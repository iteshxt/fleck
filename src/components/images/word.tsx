'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import styles from './word.module.css';

interface Props {
  /** What the word stands for, for screen readers and as the card's name */
  name: string;
  text: string;
  disabled?: boolean;
  children: (close: () => void) => ReactNode;
}

/** A word in the sentence that opens a card to change it. */
export function Word({ name, text, disabled, children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);

  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    card.current?.focus({ preventScroll: true });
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
    if (!open || e.key !== 'Escape') return;
    e.preventDefault();
    close();
  };

  return (
    <span ref={root} className={styles.word} onKeyDown={keys}>
      <button ref={button} type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-label={`${name}: ${text}`} onClick={() => setOpen(!open)}>{text}</button>
      {open && <div ref={card} className={styles.card} role="dialog" aria-label={name} tabIndex={-1}>{children(close)}</div>}
    </span>
  );
}
