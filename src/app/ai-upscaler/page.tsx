import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { UpscaleTool } from '@/components/upscale/upscale-tool';
import { describe } from '@/lib/site';

export const metadata = describe('/ai-upscaler', 'AI image upscaler that runs on your device', 'Make small or blurry pictures 2 or 4 times larger. AI draws the missing detail in your own browser, so nothing is uploaded.', 'site');

export default function AiUpscaler() {
  return (
    <>
      <Header />
      <main>
        <UpscaleTool />
      </main>
      <Footer />
    </>
  );
}
