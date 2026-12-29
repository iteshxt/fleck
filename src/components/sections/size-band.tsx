'use client';

import { useState } from 'react';
import { Band } from './band';
import styles from './band.module.css';

// Real files, made by the image tool in Chrome from the train picture (2688 × 1512, an 8.6 MB PNG)
const FILES = [
  { limit: 500, kb: 496, size: '2688 × 1512', words: 'Every pixel is still there.' },
  { limit: 200, kb: 200, size: '1677 × 943', words: 'Fewer pixels, still sharp on a screen.' },
  { limit: 100, kb: 99, size: '1130 × 635', words: 'Fine for a form or a message.' },
  { limit: 50, kb: 49, size: '720 × 405', words: 'Small, and it starts to show.' },
];

export function SizeBand() {
  const [at, setAt] = useState(1);
  const f = FILES[at]!;
  return (
    <Band
      title="Under the limit, with the best that fits"
      lead="Forms often want a picture under 200 KB. Say how many, and Fleck finds the best quality that fits. Only when that isn’t enough does it use fewer pixels."
      // eslint-disable-next-line @next/next/no-img-element
      picture={<div className={styles.picture}><img src={`/limit-${f.limit}.jpg`} alt={`The train picture in ${f.kb} KB`} loading="lazy" /></div>}
    >
      <div className={styles.limits} role="group" aria-label="File size limit">
        {FILES.map((x, i) => <button key={x.limit} type="button" aria-pressed={i === at} onClick={() => setAt(i)}>{x.limit} KB</button>)}
      </div>
      <p className={styles.said} role="status"><b>8.6 MB became {f.kb} KB</b><br />{f.size} pixels. {f.words}</p>
    </Band>
  );
}
