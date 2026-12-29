import { SoonPage } from '@/components/soon-page';
import { describe } from '@/lib/site';

export const metadata = describe('/video-upscaler', 'Video upscaler, coming soon', 'A tool that makes a video larger and sharper, frame by frame. It is planned.', 'site');

export default function VideoUpscaler() {
  return (
    <SoonPage tool="video-upscaler" meanwhile={{ text: 'For now, Fleck can take the Gemini logo off a video.', tool: 'logo' }}>
      It will make a video larger and sharper, frame by frame. Like every tool here, it will work on your own device.
    </SoonPage>
  );
}
