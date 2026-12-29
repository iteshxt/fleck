import styles from './formats.module.css';

// The sample picture at its full 1344 × 756, saved from a PNG by this tool in Chrome without a limit
const FORMATS = [
  { name: 'WebP', kb: 105, text: 'The smallest, and it can be see-through. Every current browser opens it, but some older programs and upload forms don’t.' },
  { name: 'JPG', kb: 160, text: 'The safe choice for photos. Everything opens it. Clear parts are filled with a colour, because JPG can’t be see-through.' },
  { name: 'PNG', kb: 919, text: 'Keeps every pixel exact, so it’s right for logos, screenshots and drawings. Photos get heavy, and only fewer pixels make them lighter.' },
];
const SPECK = 20;

export function Formats() {
  return (
    <section className={styles.formats} aria-labelledby="formats">
      <div className={styles.panel}>
        <h2 id="formats">Which format to pick</h2>
        <p>The lighthouse picture saved three ways. Every speck is {SPECK} KB.</p>
        <ul>
          {FORMATS.map((f) => (
            <li key={f.name}>
              <div className={styles.specks} aria-hidden="true">{Array.from({ length: Math.round(f.kb / SPECK) }, (_, i) => <i key={i} />)}</div>
              <h3>{f.name} <span>{f.kb} KB</span></h3>
              <p>{f.text}</p>
            </li>
          ))}
        </ul>
      </div>
      <p className={styles.fine}>New files don’t carry over camera or location data. Moving pictures keep only their first frame. Up to 20 images of 50 MB each. A picture can grow to 40 megapixels on a computer and 24 on a phone.</p>
    </section>
  );
}
