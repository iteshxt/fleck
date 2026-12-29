import Link from 'next/link';
import { SITE } from '@/lib/site';
import styles from './footer.module.css';

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.columns}>
          <div className={styles.note}>
            <h2>Made by one person</h2>
            <p>Hi, I’m Itesh. I build things on my own, and I made Fleck because I wanted it for myself. The code is open, so you can read it, change it or run your own.</p>
          </div>
          <div>
            <h3>Fleck</h3>
            <ul>
              <li><Link href="/">Logo remover</Link></li>
              <li><Link href="/images">Image tool</Link></li>
              <li><Link href="/#how">How it works</Link></li>
              <li><Link href="/#limits">Limits</Link></li>
              <li><Link href="/#price">Price</Link></li>
            </ul>
          </div>
          <div>
            <h3>The small print</h3>
            <ul>
              <li><Link href="/privacy">Privacy</Link></li>
              <li><Link href="/data">Data collection</Link></li>
              <li><Link href="/terms">Terms</Link></li>
              <li><Link href="/licences">Licences</Link></li>
            </ul>
          </div>
          <div>
            <h3>Elsewhere</h3>
            <ul>
              <li><Link href="/about">About me</Link></li>
              <li><a href={SITE.author}>GitHub</a></li>
              <li><a href={SITE.repo}>Source code</a></li>
            </ul>
          </div>
        </div>
        <p className={styles.fine}>
          Fleck is not affiliated with Google. Gemini is a trademark of Google LLC. Use Fleck on pictures and videos you made or have the right to edit.
        </p>
      </div>
      <div className={styles.giant} aria-hidden="true">Fleck</div>
    </footer>
  );
}
