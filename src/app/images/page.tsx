import type { Metadata, Viewport } from 'next';
import { Barlow, Barlow_Condensed } from 'next/font/google';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { FitTool } from '@/components/images/fit-tool';
import { Formats } from '@/components/images/formats';
import styles from './images.module.css';

const print = Barlow({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--print', display: 'swap' });
const narrow = Barlow_Condensed({ subsets: ['latin'], weight: ['500'], variable: '--narrow', display: 'swap' });

export const metadata: Metadata = {
  title: 'Resize, upscale and convert images',
  description: 'Make an image larger or smaller, turn JPG, PNG and WebP into each other, or get under a file size like 200 KB. Your images stay on your device.',
  alternates: { canonical: '/images' },
};
export const viewport: Viewport = { themeColor: '#1d5a49' };

export default function Images() {
  return (
    <>
      <div className={`${styles.mat} ${print.variable} ${narrow.variable}`}>
        <Header />
        <main className={styles.main}>
          <FitTool />
          <Formats />
        </main>
      </div>
      <Footer />
    </>
  );
}
