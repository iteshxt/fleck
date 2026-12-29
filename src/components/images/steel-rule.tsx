import type { ReactNode } from 'react';
import styles from './steel-rule.module.css';
import { toRule } from '@/lib/fit';

const LABELS = [[1e4, '10 KB'], [1e5, '100 KB'], [1e6, '1 MB'], [1e7, '10 MB']] as const;
const TICKS = [4, 5, 6].flatMap((power) => Array.from({ length: 9 }, (_, i) => (i + 1) * 10 ** power)).concat(1e7);

/** A steel rule for file sizes, from 10 KB to 10 MB. Each step of ten is equally long. An open one has a stop for "any size" after the last mark. */
export function SteelRule({ open = false, children }: { open?: boolean; children?: ReactNode }) {
  return (
    <div className={styles.rule}>
      <div className={styles.scale} data-open={open} aria-hidden="true">
        {TICKS.map((t) => {
          const lead = Number(String(t)[0]);
          return <i key={t} style={{ left: `${toRule(t) * 100}%` }} data-long={lead === 1} data-middle={lead === 5} />;
        })}
        {LABELS.map(([bytes, text]) => <span key={text} style={{ left: `${toRule(bytes) * 100}%` }}>{text}</span>)}
      </div>
      {open && <span className={styles.any} aria-hidden="true">any</span>}
      {children}
    </div>
  );
}
