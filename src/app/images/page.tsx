import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { FitTool } from '@/components/images/fit-tool';
import { Formats } from '@/components/images/formats';
import styles from './images.module.css';
import { describe } from '@/lib/site';

export const metadata = describe('/images', 'Resize, upscale and convert images', 'Make an image larger or smaller, crop it, turn JPG, PNG and WebP into each other, or get under a file size like 200 KB. Your images stay on your device.', 'images');

export default function Images() {
  return (
    <>
      <Header />
      <main className={styles.mat}>
        <FitTool />
        <Formats />
      </main>
      <Footer />
    </>
  );
}
