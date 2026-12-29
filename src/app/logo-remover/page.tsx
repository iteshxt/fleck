import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { HowItWorks } from '@/components/how-it-works';
import { LimitsSection } from '@/components/limits-section';
import { Tool } from '@/components/tool';
import { VideoSection } from '@/components/video-section';
import { describe } from '@/lib/site';

export const metadata = describe('/logo-remover', 'Gemini logo remover for images and videos', 'Remove the visible Gemini logo from your images and videos, and clear hidden file data. It all happens on your device.', 'logo');

const LIMITS = [
  { title: 'Rescue a badly compressed copy', text: 'Original downloads come out cleanest. Copies saved by chat apps can keep a faint trace, so use the original when you have it.' },
  { title: 'Keep videos small', text: 'Cleaned videos are often 3 to 4 times larger, because Fleck saves them at high quality.' },
  { title: 'Clean every video on every phone', text: 'Images work. For video, Fleck checks your device first and tells you if you need a computer.' },
  { title: 'Take off other logos', text: 'It knows one mark: the visible Gemini logo. If it can’t find it, it leaves your picture alone.' },
];

export default function LogoRemover() {
  return (
    <>
      <Header />
      <main>
        <Tool />
        <HowItWorks />
        <VideoSection />
        <LimitsSection limits={LIMITS} />
      </main>
      <Footer />
    </>
  );
}
