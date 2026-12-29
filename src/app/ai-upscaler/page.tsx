import { SoonPage } from '@/components/soon-page';
import { describe } from '@/lib/site';

export const metadata = describe('/ai-upscaler', 'AI upscaler, coming soon', 'A tool that makes small pictures large and draws the detail they are missing. It is planned.', 'site');

export default function AiUpscaler() {
  return (
    <SoonPage tool="ai-upscaler" meanwhile={{ text: 'Up to about twice the size, the image tool already does well.', tool: 'images' }}>
      It will make small pictures large and draw the detail they are missing. Like every tool here, it will work on your own device.
    </SoonPage>
  );
}
