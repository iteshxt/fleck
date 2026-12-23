import type { Metadata } from 'next';
import Link from 'next/link';
import { TextPage } from '@/components/text-page';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <TextPage title="Nothing here" intro="This page doesn’t exist, or it moved.">
      <p><Link href="/">Go to the start page</Link></p>
    </TextPage>
  );
}
