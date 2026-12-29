import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TextPage } from '@/components/text-page';
import { describe } from '@/lib/site';

export const metadata = describe('/licences', 'Licences', 'The licences of Fleck and the open-source software it uses.');

const PARTS = [
  { name: 'Mediabunny', licence: 'Mozilla Public License 2.0', url: 'https://github.com/Vanilagy/mediabunny', use: 'Reads and writes video files. Used unchanged; its source code is at this link.' },
  { name: 'Next.js', licence: 'MIT', url: 'https://github.com/vercel/next.js', use: 'Builds the site.' },
  { name: 'React', licence: 'MIT', url: 'https://github.com/facebook/react', use: 'Runs the page.' },
  { name: 'fflate', licence: 'MIT', url: 'https://github.com/101arrowz/fflate', use: 'Packs images into a zip.' },
  { name: 'U²-Net', licence: 'Apache License 2.0', url: 'https://github.com/xuebinqin/U-2-Net', use: 'The small model that finds the subject in the background remover. Used unchanged, in the format published by rembg (MIT).' },
  { name: 'Real-ESRGAN', licence: 'BSD 3-Clause', url: 'https://github.com/xinntao/Real-ESRGAN', use: 'The small general model (realesr-general-x4v3) that draws the detail in the AI upscaler. Stored with shorter numbers, otherwise unchanged. Its licence is below.' },
  { name: 'ONNX Runtime Web', licence: 'MIT', url: 'https://github.com/microsoft/onnxruntime', use: 'Runs these models in the browser.' },
  { name: 'Familjen Grotesk', licence: 'SIL Open Font License 1.1', url: 'https://github.com/Familjen-Sthlm/Familjen-Grotesk', use: 'The typeface.' },
];

const REAL_ESRGAN = readFileSync(join(process.cwd(), 'src/app/licences/real-esrgan.txt'), 'utf8');

export default function Licences() {
  const own = readFileSync(join(process.cwd(), 'LICENSE'), 'utf8');
  return (
    <TextPage title="Licences" intro="Fleck is open source, and it stands on other people’s open source.">
      <h2>Fleck</h2>
      <pre>{own}</pre>
      <h2>Software Fleck uses</h2>
      <ul>
        {PARTS.map((p) => (
          <li key={p.name}><a href={p.url}>{p.name}</a>, {p.licence}. {p.use}</li>
        ))}
      </ul>
      <h2>Real-ESRGAN’s licence</h2>
      <pre>{REAL_ESRGAN}</pre>
    </TextPage>
  );
}
