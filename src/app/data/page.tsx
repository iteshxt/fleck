import { TextPage } from '@/components/text-page';
import { SITE, describe } from '@/lib/site';

export const metadata = describe('/data', 'Data collection', 'Everything Fleck stores and sends, in one short list.');

export default function Data() {
  return (
    <TextPage title="Data collection" intro="The short version: I collect nothing." updated="29 December 2026">
      <h2>What Fleck sends</h2>
      <p>Your browser asks this site for its own pages, code, fonts, example pictures and the model that finds the subject of a picture. Nothing about your files goes out: not the files, their names, their sizes or the results.</p>
      <h2>What Fleck keeps in your browser</h2>
      <ul>
        <li><strong>Light or dark:</strong> if you use the switch, your choice is saved in your browser so it’s there next time. Clearing this site’s data removes it.</li>
        <li><strong>The background remover’s model:</strong> about 8 MB, loaded from this site when you open any page and kept, so cutting out a picture starts sooner. It’s the same for everyone and holds nothing about you. If your browser is set to save data, it’s loaded only when you open the background remover. Clearing this site’s data removes it.</li>
        <li><strong>Your files:</strong> held in memory while the page is open, and gone when you close it.</li>
      </ul>
      <h2>What Fleck removes from your files</h2>
      <p>Pictures and videos can carry hidden details, such as the app that made them, dates, places and content credentials. Fleck leaves these out of the clean copy. Your original file isn’t changed.</p>
      <h2>What the host receives</h2>
      <p>Vercel, which hosts the site, handles ordinary connection details such as IP addresses to deliver the pages. I don’t use them to work out who visits.</p>
      <h2>Check it yourself</h2>
      <p>Open your browser’s developer tools, choose the network tab and clean a file. You can also turn your internet off once the page has loaded and an image has been cleaned: images keep working. The <a href={SITE.repo}>source code</a> is open too.</p>
    </TextPage>
  );
}
