import { toRule } from '@/lib/fit';
import { SteelRule } from './steel-rule';
import styles from './formats.module.css';

// The sample picture at its full 1344 × 756, saved from a PNG by this tool in Chrome without a limit
const FORMATS = [
  { name: 'WebP', bytes: 105_000, text: 'The smallest, and it can be see-through. Every current browser opens it, but some older programs and upload forms don’t.' },
  { name: 'JPG', bytes: 160_000, text: 'The safe choice for photos. Everything opens it. Clear parts are filled with a colour, because JPG can’t be see-through.' },
  { name: 'PNG', bytes: 919_000, text: 'Keeps every pixel exact, so it’s right for logos, screenshots and drawings. Photos get heavy, and only fewer pixels make them lighter.' },
];

export function Formats() {
  return (
    <section className={styles.formats} aria-labelledby="formats">
      <h2 id="formats">Which format to pick</h2>
      <p className={styles.intro}>The lighthouse picture, 1344 × 756, saved three ways.</p>
      <div className={styles.measure}>
        {FORMATS.map((f) => (
          <p key={f.name} style={{ left: `calc(16px + (100% - 32px) * ${toRule(f.bytes)})` }}><b>{f.name}</b> <span>{f.bytes / 1000} KB</span></p>
        ))}
        <SteelRule />
      </div>
      <dl className={styles.list}>
        {FORMATS.map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{f.text}</dd></div>)}
      </dl>
      <p className={styles.fine}>New files don’t carry over camera or location data. Moving pictures keep only their first frame. Up to 20 images of 50 MB each. A picture can grow to 40 megapixels on a computer and 24 on a phone.</p>
    </section>
  );
}
