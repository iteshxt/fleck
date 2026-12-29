import { SoonPage } from '@/components/soon-page';
import { describe } from '@/lib/site';

export const metadata = describe('/background-remover', 'Background remover, coming soon', 'A tool that cuts out what matters in a picture and leaves the rest clear, green screens included. It is being built.', 'site');

export default function BackgroundRemover() {
  return (
    <SoonPage tool="background" meanwhile={{ text: 'Until then, crop a picture down to what matters.', tool: 'images' }}>
      It will cut out what matters and leave the rest clear, green screens included. Like every tool here, it will work on your own device.
    </SoonPage>
  );
}
