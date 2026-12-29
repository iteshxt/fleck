'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { TOOLS } from '@/lib/tools';
import { Mark } from './mark';
import { ThemeSwitch } from './theme-switch';
import { ToolsMenu } from './tools-menu';
import styles from './header.module.css';

/** Spans the page at the top and gathers into a pill once the page scrolls. */
export function Header() {
  const [gathered, setGathered] = useState(false);
  const [scattered, setScattered] = useState(false);
  const settle = useRef(0);
  const path = usePathname();
  const onTool = TOOLS.some((t) => t.path === path);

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
          {/* Tool pages lead to the other tools, everything else to the start page's sections */}
          {onTool ? (
            <>
              <ToolsMenu label="All tools" className={styles.all} />
              {TOOLS.filter((t) => t.ready || t.path === path).map((t) => <Link key={t.id} href={t.path} aria-current={t.path === path ? 'page' : undefined} className={styles.tool}>{t.name}</Link>)}
            </>
          ) : (
            <>
              <ToolsMenu label="Tools" />
              <Link href="/#price">Price</Link>
              <Link href="/about" className={styles.optional}>About me</Link>
            </>
          )}
          <ThemeSwitch />
        </nav>
      </div>
    </header>
  );
}
