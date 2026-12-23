import type { ReactNode } from 'react';
import { Footer } from './footer';
import { Header } from './header';
import styles from './text-page.module.css';

export function TextPage({ title, intro, updated, children }: { title: string; intro: string; updated?: string; children: ReactNode }) {
  return (
    <>
      <Header />
      <main>
        <div className={styles.band}>
          <div className={styles.inner}>
            <h1>{title}</h1>
            <p className="lead">{intro}</p>
          </div>
        </div>
        <div className={`${styles.inner} ${styles.text}`}>
          {children}
          {updated && <p className="small">Last changed on {updated}.</p>}
        </div>
      </main>
      <Footer />
    </>
  );
}
