import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { FitTool } from '@/components/images/fit-tool';
import { Formats } from '@/components/images/formats';
import { LimitsSection } from '@/components/limits-section';
import { SizeBand } from '@/components/sections/size-band';
import styles from './images.module.css';
import { describe } from '@/lib/site';

export const metadata = describe('/images', 'Image resizer, cropper and converter', 'Make an image larger or smaller, crop it, turn JPG, PNG and WebP into each other, or get under a file size like 200 KB. Your images stay on your device.', 'images');

const LIMITS = [
  { title: 'Make up detail', text: 'A picture made larger here stays sharp, but shows nothing the file doesn’t hold. If you want detail drawn in, use the AI upscaler.' },
  { title: 'Keep a picture moving', text: 'GIFs and other moving pictures keep only their first frame.' },
  { title: 'Squeeze a PNG', text: 'PNG keeps every pixel exact, so only fewer pixels make it lighter. For photos, take JPG or WebP.' },
  { title: 'Grow without end', text: 'Up to 40 megapixels on a computer and 24 on a phone, and up to 20 pictures of 50 MB at a time.' },
];

export default function Images() {
  return (
    <>
      <Header />
      <main className={styles.mat}>
        <FitTool />
        <Formats />
        <SizeBand />
        <LimitsSection limits={LIMITS} />
      </main>
      <Footer />
    </>
  );
}
