import type { Metadata } from 'next';
import { TextPage } from '@/components/text-page';
import { SITE } from '@/lib/site';

export const metadata: Metadata = { title: 'About me', description: 'Who made Fleck, and why.', alternates: { canonical: '/about' } };

export default function About() {
  return (
    <TextPage title="Hi, I’m Itesh" intro="I build things on my own. Fleck is one of them.">
      <h2>Why I made this</h2>
      <p>I wanted a clean copy of pictures I had made with Gemini, without sending them to a stranger’s server. So I built a tool that does the work in the browser, and put it online in case you want the same.</p>
      <h2>Why it’s free</h2>
      <p>Your own device does the work, so it costs me next to nothing to run. There are no ads and no accounts. It’s a hobby project.</p>
      <h2>Look inside</h2>
      <p>The code is open under the MIT licence. You can <a href={SITE.repo}>read it on GitHub</a>, report a problem there, or run your own copy. More of my work is on <a href={SITE.author}>my GitHub profile</a>.</p>
    </TextPage>
  );
}
