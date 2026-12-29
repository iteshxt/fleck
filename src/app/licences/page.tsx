import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import { TextPage } from '@/components/text-page';

export const metadata: Metadata = { title: 'Licences', description: 'The licences of Fleck and the open-source software it uses.', alternates: { canonical: '/licences' } };

const PARTS = [
  { name: 'Mediabunny', licence: 'Mozilla Public License 2.0', url: 'https://github.com/Vanilagy/mediabunny', use: 'Reads and writes video files. Used unchanged; its source code is at this link.' },
  { name: 'Next.js', licence: 'MIT', url: 'https://github.com/vercel/next.js', use: 'Builds the site.' },
  { name: 'React', licence: 'MIT', url: 'https://github.com/facebook/react', use: 'Runs the page.' },
  { name: 'fflate', licence: 'MIT', url: 'https://github.com/101arrowz/fflate', use: 'Packs images into a zip.' },
  { name: 'Familjen Grotesk', licence: 'SIL Open Font License 1.1', url: 'https://github.com/Familjen-Sthlm/Familjen-Grotesk', use: 'The typeface.' },
  { name: 'Barlow', licence: 'SIL Open Font License 1.1', url: 'https://github.com/jpt/barlow', use: 'The typeface of the image tool.' },
];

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
    </TextPage>
  );
}
