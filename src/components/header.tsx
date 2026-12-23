'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Mark } from './mark';
import { ThemeSwitch } from './theme-switch';
import styles from './header.module.css';

/** Spans the page at the top and gathers into a pill once the page scrolls. */
export function Header({ overPicture = false }: { overPicture?: boolean }) {
  const [gathered, setGathered] = useState(false);
  const [scattered, setScattered] = useState(false);
  const settle = useRef(0);

  useEffect(() => {
    let was = false;
    const onScroll = () => {
      const now = scrollY > 60;
      if (now === was) return;
      was = now;
      setGathered(now);
      setScattered(true);
      clearTimeout(settle.current);
      settle.current = window.setTimeout(() => setScattered(false), 260);
    };
    onScroll();
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      removeEventListener('scroll', onScroll);
      clearTimeout(settle.current);
    };
  }, []);

  return (
    <header className={styles.header} data-gathered={gathered} data-over-picture={overPicture}>
      <div className={styles.bar}>
        <Link
          href="/"
          className={styles.brand}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setScattered(true)}
          onPointerLeave={() => setScattered(false)}
        >
          <Mark className={styles.mark} dots={30} from={0} scattered={scattered} />
          Fleck
        </Link>
        <nav aria-label="Main" className={styles.nav}>
          <Link href="/#how">How it works</Link>
          <Link href="/#limits" className={styles.optional}>Limits</Link>
          <Link href="/#price">Price</Link>
          <ThemeSwitch />
        </nav>
      </div>
    </header>
  );
}
