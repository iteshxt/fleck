import styles from './formats.module.css';

// The sample picture at its full 1344 × 756, saved from a PNG by this tool in Chrome without a limit
const FORMATS = [
  { name: 'WebP', kb: 210, text: 'The smallest, and it can be see-through. Every current browser opens it, but some older programs and upload forms don’t.' },
  { name: 'JPG', kb: 333, text: 'The safe choice for photos. Everything opens it. Clear parts are filled with a colour, because JPG can’t be see-through.' },
  { name: 'PNG', kb: 1641, text: 'Keeps every pixel exact, so it’s right for logos, screenshots and drawings. Photos get heavy, and only fewer pixels make them lighter.' },
];
const SPECK = 40;

export function Formats() {
  return (
    <section className={styles.formats} id="how" aria-labelledby="formats">
      <div className={styles.panel}>
        <h2 id="formats">Which format to pick</h2>
        <p>The train picture saved three ways. Every speck is {SPECK} KB.</p>
        <ul>
          {FORMATS.map((f) => (
            <li key={f.name}>
              <div className={styles.specks} aria-hidden="true">{Array.from({ length: Math.round(f.kb / SPECK) }, (_, i) => <i key={i} />)}</div>
              <h3>{f.name} <span>{f.kb < 1000 ? `${f.kb} KB` : `${(f.kb / 1000).toFixed(1)} MB`}</span></h3>
              <p>{f.text}</p>
            </li>
          ))}
        </ul>
      </div>
      <p className={styles.fine}>New files don’t carry over camera or location data.</p>
    </section>
  );
}
