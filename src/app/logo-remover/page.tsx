import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { HowItWorks } from '@/components/how-it-works';
import { LimitsSection } from '@/components/limits-section';
import { Tool } from '@/components/tool';
import { VideoSection } from '@/components/video-section';
import { describe } from '@/lib/site';

export const metadata = describe('/logo-remover', 'Take the Gemini logo off your pictures', 'Remove the visible Gemini logo from your images and videos, and clear hidden file data. It all happens on your device.', 'logo');

export default function LogoRemover() {
  return (
    <>
      <Header />
      <main>
        <Tool />
        <HowItWorks />
        <VideoSection />
        <LimitsSection />
      </main>
      <Footer />
    </>
  );
}
