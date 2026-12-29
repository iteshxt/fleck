import { CutoutTool } from '@/components/cutout/cutout-tool';
import { Footer } from '@/components/footer';
import { Header } from '@/components/header';
import { LimitsSection } from '@/components/limits-section';
import { ScreenBand } from '@/components/sections/screen-band';
import { Steps } from '@/components/sections/steps';
import { describe } from '@/lib/site';

export const metadata = describe('/background-remover', 'Background remover for pictures and green screen videos', 'Cut out what matters in a picture, or take the green screen out of a picture or video. Save it clear or on a new background. It all happens on your device.', 'background');

const LIMITS = [
  { title: 'Know what else you want', text: 'It keeps the one thing that stands out. If something else should stay, paint it back with the brush.' },
  { title: 'Get every cable and spoke', text: 'Very thin things and small gaps can need a touch by hand.' },
  { title: 'Cut you out of any video', text: 'Videos need a green or blue screen behind you. Pictures don’t.' },
  { title: 'Make clear videos that open everywhere', text: 'They are saved as WebM, and some editing programs can’t open that. Put a colour behind, and you get an MP4.' },
];

export default function BackgroundRemover() {
  return (
    <>
      <Header />
      <main>
        <CutoutTool />
        <Steps
          title="It looks twice, then follows the edge" lead="A small AI model finds the subject. What comes after makes the cut clean." tone="sand" fit="contain" first={2}
          steps={[
            { name: 'First look', text: 'The whole picture, very small. It sees the mug, but the outline is soft and hazy.', src: '/step-1.webp', alt: 'A mug of coffee with a soft, hazy outline' },
            { name: 'Closer look', text: 'Only the part with the mug. The shape is complete, but the edge is rough.', src: '/step-2.webp', alt: 'The mug with a complete but rough outline' },
            { name: 'The edge', text: 'The cut moves to the picture’s own edges, around the rim and through the handle.', src: '/step-3.webp', alt: 'The mug, cleanly cut out' },
          ]}
        />
        <ScreenBand />
        <LimitsSection limits={LIMITS} />
      </main>
      <Footer />
    </>
  );
}
