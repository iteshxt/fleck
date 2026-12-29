import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { LimitsSection } from '@/components/limits-section';
import { ChipBand } from '@/components/sections/chip-band';
import { Steps } from '@/components/sections/steps';
import { UpscaleTool } from '@/components/upscale/upscale-tool';
import { describe } from '@/lib/site';

export const metadata = describe('/ai-upscaler', 'AI image upscaler that runs on your device', 'Make small or blurry pictures 2 or 4 times larger. AI draws the missing detail in your own browser, so nothing is uploaded.', 'upscaler');

const LIMITS = [
  { title: 'Prove anything', text: 'New detail is drawn, not recovered. Don’t use it to read a number plate or to recognise someone.' },
  { title: 'Save a face of a few pixels', text: 'When almost nothing is left of a face, it comes out smudged.' },
  { title: 'Leave soft things soft', text: 'Blurred grass and leaves behind the subject can turn sharper than they were.' },
  { title: 'Make large pictures larger', text: 'It takes up to 4 megapixels on a computer and 2 on a phone. Larger ones have enough detail already.' },
];

export default function AiUpscaler() {
  return (
    <>
      <Header />
      <main>
        <UpscaleTool />
        <Steps
          title="It draws. It doesn’t remember." lead="A small picture no longer holds the hairs, so nobody can bring them back. The AI has learned from many pictures and draws what was probably there." tone="plum" fit="cover" first={2}
          steps={[
            { name: 'What the file holds', text: '160 by 160 pixels of the picture above. This is all there is.', src: '/detail-small.png', alt: 'The guinea pig’s face in coarse squares', pixels: true },
            { name: 'Plainly enlarged', text: 'The same pixels, smoothed. Larger, but blurry.', src: '/detail-small.png', alt: 'The guinea pig’s face, blurry' },
            { name: 'Drawn by AI', text: 'Hairs, whiskers and clean edges. They look right, but they are a good guess.', src: '/detail-ai.webp', alt: 'The guinea pig’s face, sharp and with single hairs' },
          ]}
        />
        <ChipBand />
        <LimitsSection limits={LIMITS} />
      </main>
      <Footer />
    </>
  );
}
