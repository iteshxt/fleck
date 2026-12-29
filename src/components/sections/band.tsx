import type { ReactNode } from 'react';
import styles from '../video-section.module.css';

/** The dark band of a tool page: a heading, a picture, and the controls docked to it. */
export function Band({ title, lead, picture, children }: { title: string; lead: string; picture: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <div className={styles.head}>
        <h2>{title}</h2>
        <p className="lead">{lead}</p>
      </div>
      <div className={styles.bench}>
        {picture}
        <div className={styles.dock}>{children}</div>
      </div>
    </section>
  );
}
