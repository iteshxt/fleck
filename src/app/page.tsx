import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { HowItWorks } from '@/components/how-it-works';
import { LimitsSection } from '@/components/limits-section';
import { PriceSection } from '@/components/price-section';
import { Tool } from '@/components/tool';
import { VideoSection } from '@/components/video-section';

export const metadata = { alternates: { canonical: '/' } };

export default function Home() {
  return (
    <>
      <Header overPicture />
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
