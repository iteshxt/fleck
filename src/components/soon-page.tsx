import Link from 'next/link';
import type { ReactNode } from 'react';
import { toolById, type Tool } from '@/lib/tools';
import { Backdrop } from './backdrop';
import { Footer } from './footer';
import { Header } from './header';
import styles from './soon-page.module.css';

/** A tool that is planned but not there yet. The logo behind it is only partly filled in, like the tool. */
export function SoonPage({ tool, children, meanwhile }: { tool: Tool['id']; children: ReactNode; meanwhile: { text: string; tool: Tool['id'] } }) {
  const { name } = toolById(tool);
  const now = toolById(meanwhile.tool);
  return (
    <>
      <Header />
      <main className={styles.page}>
        <Backdrop className={styles.backdrop} progress={0.16} scattered={false} />
        <p className={styles.soon}>Coming soon</p>
        <h1>{name}</h1>
        <p className="lead">{children}</p>
        <div className={styles.dock}>
          <p>{meanwhile.text}</p>
          <Link href={now.path}>Open the {now.name.toLowerCase()}</Link>
        </div>
      </main>
      <Footer />
    </>
  );
}
