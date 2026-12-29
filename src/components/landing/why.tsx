import Link from 'next/link';
import { SITE } from '@/lib/site';
import styles from './why.module.css';

export function Why() {
  return (
    <section className={styles.why}>
      <h2>Your files stay with you</h2>
      <p>Every tool runs inside your browser, on your own computer or phone. There is no upload, no account and no tracking. You don’t have to take my word for it: the <a href={SITE.repo}>code is open</a>, and the <Link href="/data">data page</Link> shows how to check it yourself.</p>
    </section>
  );
}
