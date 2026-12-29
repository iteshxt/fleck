import styles from './limits-section.module.css';

const COLOURS = ['--sulphur', '--ember', '--lichen', '--dusk'];

/** Four honest answers. The headings finish the sentence "It won't". */
export function LimitsSection({ limits }: { limits: { title: string; text: string }[] }) {
  return (
    <section id="limits" className={styles.section}>
      <div className={styles.inner}>
        <h2>What it won’t do</h2>
        <dl className={styles.list}>
          {limits.map((l, i) => (
            <div key={l.title} style={{ '--dot': `var(${COLOURS[i % COLOURS.length]})` } as React.CSSProperties}>
              <dt>{l.title}</dt>
              <dd>{l.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
