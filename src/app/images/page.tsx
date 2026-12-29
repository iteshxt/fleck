import type { Metadata } from 'next';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { FitTool } from '@/components/images/fit-tool';
import { Formats } from '@/components/images/formats';

export const metadata: Metadata = {
  title: 'Resize, upscale and convert images',
  description: 'Make an image larger or smaller, turn JPG, PNG and WebP into each other, or get under a file size like 200 KB. Your images stay on your device.',
  alternates: { canonical: '/images' },
};

export default function Images() {
  return (
    <>
      <Header />
      <main>
        <FitTool />
        <Formats />
      </main>
      <Footer />
    </>
  );
}
