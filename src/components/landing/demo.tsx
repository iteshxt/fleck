import type { CSSProperties } from 'react';
import { Mark } from '../mark';
import styles from './demo.module.css';

const BITS = Array.from({ length: 26 }, (_, i) => ({ '--turn': `${(i * 137.5) % 360}deg`, '--far': `${22 + ((i * 29) % 62)}px` }) as CSSProperties);

/** A picture, showing what a tool does to it. */
export function Demo({ show, className }: { show: 'logo' | 'images' | 'background' | 'ai-upscaler'; className?: string }) {
  return (
    <div className={`${styles.demo} ${className}`} data-show={show} aria-hidden="true">
      {/* eslint-disable @next/next/no-img-element */}
      {show === 'logo' && (
        <div className={styles.near}>
          <img src="/lighthouse-clean.webp" alt="" loading="lazy" />
          <img className={styles.star} src="/lighthouse.webp" alt="" loading="lazy" />
          <span className={styles.burst}>{BITS.map((style, i) => <i key={i} style={style} />)}</span>
        </div>
      )}
      {show === 'images' && (
        <>
          <img src="/lighthouse-clean.webp" alt="" loading="lazy" />
          <span className={styles.corner}><Mark dots={22} /></span>
        </>
      )}
      {show === 'ai-upscaler' && (
        <div className={styles.lens}>
          <img src="/small.jpg" alt="" loading="lazy" />
          <div className={styles.sharp}><img src="/small-upscaled.webp" alt="" loading="lazy" /></div>
          <i className={styles.edge} />
        </div>
      )}
      {show === 'background' && <img src="/apple-cutout.webp" alt="" loading="lazy" />}
    </div>
  );
}
