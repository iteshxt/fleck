import type { ComponentProps } from 'react';
import styles from './soft-image.module.css';

interface Props extends Omit<ComponentProps<'img'>, 'src'> {
  src: string;
  /** From lib/previews */
  preview: string;
  /** The picture has see-through parts, so the preview has to go once it is there */
  clear?: boolean;
}

/**
 * An example picture that is never missing: a soft preview comes with the page, and the picture fades in over it in one
 * piece. A small script in the layout marks pictures that have arrived, so this works before the page's code has loaded.
 */
export function SoftImage({ src, preview, clear, className = '', alt, ...rest }: Props) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={preview} alt="" aria-hidden="true" data-preview data-clear={clear} className={`${styles.preview} ${className}`} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img {...rest} src={src} alt={alt} data-soft suppressHydrationWarning className={`${styles.picture} ${className}`} />
    </>
  );
}
