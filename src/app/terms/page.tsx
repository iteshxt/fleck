import type { Metadata } from 'next';
import Link from 'next/link';
import { TextPage } from '@/components/text-page';

export const metadata: Metadata = { title: 'Terms', description: 'The few rules for using Fleck.', alternates: { canonical: '/terms' } };

export default function Terms() {
  return (
    <TextPage title="Terms" intro="A few plain rules. By using Fleck, you agree to them." updated="24 December 2026">
      <h2>Use it on your own work</h2>
      <p>Use Fleck on pictures and videos you made, or have the right to edit. Don’t use it to pass off someone else’s work as yours, to mislead people, or to break the law.</p>
      <h2>Other rules still apply</h2>
      <p>What you make with Gemini is also covered by Google’s terms, and the places where you post may ask you to say when something was made with AI. Removing a logo doesn’t change any of that. Following those rules is up to you.</p>
      <h2>What Fleck does</h2>
      <p>It removes the visible Gemini logo and clears file data. It doesn’t promise a perfect result, and it doesn’t make a file untraceable or hide how it was made. Check the result before you use it, and keep your original.</p>
      <h2>No guarantee</h2>
      <p>Fleck is a free hobby project, provided as it is, without a warranty of any kind. As far as the law allows, I’m not responsible for loss or damage that comes from using it.</p>
      <h2>Names</h2>
      <p>Fleck is not affiliated with, or approved by, Google. Gemini is a trademark of Google LLC.</p>
      <h2>The code</h2>
      <p>Fleck’s code is free to use, change and share under the MIT licence. It’s printed on the <Link href="/licences">licences</Link> page.</p>
      <h2>Changes</h2>
      <p>These terms may change as Fleck does. The date below shows when they last did.</p>
    </TextPage>
  );
}
