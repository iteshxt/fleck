import Link from 'next/link';
import { TextPage } from '@/components/text-page';
import { describe } from '@/lib/site';

export const metadata = describe('/terms', 'Terms', 'The few rules for using Fleck.');

export default function Terms() {
  return (
    <TextPage title="Terms" intro="A few plain rules. By using Fleck, you agree to them." updated="30 December 2026">
      <h2>Use it on your own work</h2>
      <p>Use Fleck on pictures and videos you made, or have the right to edit. Don’t use it to pass off someone else’s work as yours, to mislead people, or to break the law.</p>
      <h2>Pictures of other people</h2>
      <p>Cutting someone out of a picture, putting them in front of another background or sharpening their face can change what a picture says about them. Ask them first, and don’t make pictures that would hurt or deceive.</p>
      <h2>Other rules still apply</h2>
      <p>What you make with Gemini is also covered by Google’s terms, and the places where you post may ask you to say when something was made or changed with AI. Removing a logo doesn’t change any of that. Following those rules is up to you.</p>
      <h2>What Fleck does</h2>
      <p>It removes the visible Gemini logo, resizes and converts pictures, removes backgrounds and green screens, and makes small pictures larger. New files don’t carry over hidden file data. None of this promises a perfect result, and none of it makes a file untraceable or hides how it was made. Check the result before you use it, and keep your original.</p>
      <h2>AI makes things up</h2>
      <p>The AI upscaler draws detail that wasn’t in the file. It looks likely, but it isn’t real. Don’t use an upscaled picture as proof, to identify someone, or for medical, legal or safety decisions.</p>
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
