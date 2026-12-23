import styles from './limits-section.module.css';

const LIMITS = [
  { colour: '--sulphur', title: 'Rescue a badly compressed copy', text: 'Original downloads come out cleanest. Copies saved by chat apps can keep a faint trace, so use the original when you have it.' },
  { colour: '--ember', title: 'Keep videos small', text: 'Cleaned videos are often 3 to 4 times larger, because Fleck saves them at high quality.' },
  { colour: '--lichen', title: 'Clean every video on every phone', text: 'Images work. For video, Fleck checks your device first and tells you if you need a computer.' },
  { colour: '--dusk', title: 'Take off other logos', text: 'It knows one mark: the visible Gemini logo. If it can’t find it, it leaves your picture alone.' },
];

export function LimitsSection() {
  return (
    <section id="limits" className={styles.section}>
      <div className={styles.inner}>
        <h2>What it won’t do</h2>
        <dl className={styles.list}>
          {LIMITS.map((l) => (
            <div key={l.title} style={{ '--dot': `var(${l.colour})` } as React.CSSProperties}>
              <dt>{l.title}</dt>
              <dd>{l.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
