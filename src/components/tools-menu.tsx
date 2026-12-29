'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import { TOOLS } from '@/lib/tools';
import styles from './tools-menu.module.css';

/** Every tool, under one word. Opens under the mouse, and with a tap or the keyboard where there is none. */
export function ToolsMenu({ label, className = '' }: { label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const leaving = useRef(0);
  const id = useId();
  const path = usePathname();

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (root.current?.contains(document.activeElement)) button.current?.focus();
      setOpen(false);
    };
    const outside = (e: Event) => !root.current?.contains(e.target as Node) && setOpen(false);
    addEventListener('keydown', key);
    addEventListener('pointerdown', outside);
    addEventListener('focusin', outside);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('pointerdown', outside);
      removeEventListener('focusin', outside);
    };
  }, [open]);
  useEffect(() => () => clearTimeout(leaving.current), []);

  return (
    <div
      ref={root}
      className={`${styles.root} ${className}`}
      data-open={open}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'mouse') return;
        clearTimeout(leaving.current);
        setOpen(true);
      }}
      onPointerLeave={(e) => {
        // A moment of grace for a mouse that cuts the corner on its way to the list
        if (e.pointerType === 'mouse') leaving.current = window.setTimeout(() => setOpen(false), 180);
      }}
    >
      <button
        ref={button}
        type="button"
        className={styles.button}
        aria-expanded={open}
        aria-controls={id}
        // The mouse has opened it already, and a click shouldn't take it away again
        onClick={(e) => setOpen((was) => ((e.nativeEvent as PointerEvent).pointerType === 'mouse' ? true : !was))}
      >
        {label}
        <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <div id={id} className={styles.drop}>
        <ul>
          {TOOLS.map((t) => (
            <li key={t.id}>
              <Link href={t.path} aria-current={t.path === path ? 'page' : undefined} data-soon={!t.ready} onClick={() => setOpen(false)}>
                <span>{t.name}</span>
                <small>{t.ready ? t.hint : 'Coming soon'}</small>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
