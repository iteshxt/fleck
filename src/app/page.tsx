import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { HowItWorks } from '@/components/how-it-works';
import { LimitsSection } from '@/components/limits-section';
import { PriceSection } from '@/components/price-section';
import { Tool } from '@/components/tool';
import { VideoSection } from '@/components/video-section';
import { SITE, describe } from '@/lib/site';

export const metadata = describe('/', 'Fleck: take the Gemini logo off your pictures', SITE.description);

export default function Home() {
  return (
    <>
      <Header />
      <main>
        <Tool />
        <HowItWorks />
        <VideoSection />
        <LimitsSection />
        <PriceSection />
      </main>
      <Footer />
    </>
  );
}
