import type { CSSProperties } from 'react';
import { PREVIEWS } from '@/lib/previews';
import { Mark } from '../mark';
import { SoftImage } from '../soft-image';
import styles from './demo.module.css';

const BITS = Array.from({ length: 26 }, (_, i) => ({ '--turn': `${(i * 137.5) % 360}deg`, '--far': `${22 + ((i * 29) % 62)}px` }) as CSSProperties);

/** A picture, showing what a tool does to it. */
export function Demo({ show, className }: { show: 'logo' | 'images' | 'background' | 'ai-upscaler'; className?: string }) {
  return (
    <div className={`${styles.demo} ${className}`} data-show={show} aria-hidden="true">
      {/* eslint-disable @next/next/no-img-element */}
      {show === 'logo' && (
        <div className={styles.near}>
          <SoftImage src="/lighthouse-clean.webp" preview={PREVIEWS.lighthouse} alt="" loading="lazy" />
          <img className={styles.star} src="/lighthouse.webp" alt="" loading="lazy" />
          <span className={styles.burst}>{BITS.map((style, i) => <i key={i} style={style} />)}</span>
        </div>
      )}
      {show === 'images' && (
        <>
          <SoftImage src="/lighthouse-clean.webp" preview={PREVIEWS.lighthouse} alt="" loading="lazy" />
          <span className={styles.corner}><Mark dots={22} /></span>
        </>
      )}
      {show === 'ai-upscaler' && (
        <div className={styles.lens}>
          <SoftImage src="/guinea-pig-small.jpg" preview={PREVIEWS.guineaPig} alt="" loading="lazy" />
          <div className={styles.sharp}><SoftImage src="/guinea-pig-large.webp" preview={PREVIEWS.guineaPig} alt="" loading="lazy" /></div>
          <i className={styles.edge} />
        </div>
      )}
      {show === 'background' && <div className={styles.square}><SoftImage src="/apple-cutout.webp" preview={PREVIEWS.appleCutout} clear alt="" loading="lazy" /></div>}
    </div>
  );
}
