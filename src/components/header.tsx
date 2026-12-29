'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Mark } from './mark';
import { ThemeSwitch } from './theme-switch';
import styles from './header.module.css';

/** Spans the page at the top and gathers into a pill once the page scrolls. */
export function Header() {
  const [gathered, setGathered] = useState(false);
  const [scattered, setScattered] = useState(false);
  const settle = useRef(0);
  const images = usePathname() === '/images';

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

  // On the start page itself the link would do nothing, so go to the top and drop any #section from the address
  const toTop = (e: MouseEvent) => {
    if (location.pathname !== '/' || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    history.replaceState(history.state, '', '/');
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };

  return (
    <header className={styles.header} data-gathered={gathered}>
      <div className={styles.bar}>
        <Link
          href="/"
          className={styles.brand}
          aria-label="Fleck, back to the top of the start page"
          onClick={toTop}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setScattered(true)}
          onPointerLeave={() => setScattered(false)}
        >
          <Mark className={styles.mark} dots={30} from={0} scattered={scattered} />
          Fleck
        </Link>
        <nav aria-label="Main" className={styles.nav}>
          {images ? (
            <>
              <Link href="/">Logo remover</Link>
              <Link href="/images" aria-current="page">Image tool</Link>
            </>
          ) : (
            <>
              <Link href="/#how" className={styles.optional}>How it works</Link>
              <Link href="/#limits" className={styles.optional}>Limits</Link>
              <Link href="/#price">Price</Link>
              <Link href="/images">Image tool</Link>
            </>
          )}
          <ThemeSwitch />
        </nav>
      </div>
    </header>
  );
}
