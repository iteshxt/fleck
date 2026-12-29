import { CutoutTool } from '@/components/cutout/cutout-tool';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { describe } from '@/lib/site';

export const metadata = describe('/background-remover', 'Remove the background from pictures and green screen videos', 'Cut out what matters in a picture, or take the green screen out of a picture or video. Save it clear or on a new background. It all happens on your device.', 'site');

export default function BackgroundRemover() {
  return (
    <>
      <Header />
      <main>
        <CutoutTool />
      </main>
      <Footer />
    </>
  );
}
