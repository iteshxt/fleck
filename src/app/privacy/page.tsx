import Link from 'next/link';
import { TextPage } from '@/components/text-page';
import { SITE, describe } from '@/lib/site';

export const metadata = describe('/privacy', 'Privacy', 'Your files stay on your device. Fleck has no accounts, analytics or cookies.');

export default function Privacy() {
  return (
    <TextPage title="Privacy" intro="Your files stay on your device. There is nothing to sign up for and nothing that follows you around." updated="30 December 2026">
      <h2>Your pictures and videos</h2>
      <p>All four tools open, change and save your files inside your browser. The files are never uploaded, and I can’t see them. When you go from one tool to another, the picture stays in your browser’s memory. When you close the page, Fleck’s copies are gone. Only the files you downloaded remain.</p>
      <h2>The AI</h2>
      <p>The background remover and the upscaler use small AI models. Your browser downloads them from this site and runs them on your own processor or graphics chip. They don’t learn from your pictures, and nothing about your pictures goes back.</p>
      <h2>No tracking</h2>
      <p>Fleck has no analytics, no advertising, no cookies and no scripts from other companies. Even the font comes from this site.</p>
      <h2>The company that hosts the site</h2>
      <p>The pages are hosted by Vercel. Like any web host, it receives ordinary connection details when your browser asks for a page, such as your IP address, your browser type and the time. Your files are not part of that. Vercel explains what it does in <a href="https://vercel.com/legal/privacy-policy">its privacy policy</a>.</p>
      <h2>Links to other sites</h2>
      <p>A few pages link to GitHub and to my other projects. Once you follow a link, that site’s own rules apply.</p>
      <h2>Questions</h2>
      <p>The full list of what is and isn’t stored is on the <Link href="/data">data collection</Link> page. For anything else, open an issue <a href={SITE.repo}>on GitHub</a>. Issues are public, so leave out anything private.</p>
    </TextPage>
  );
}
