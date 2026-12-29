import type { Metadata, Viewport } from 'next';
import { Familjen_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import { Preload } from '@/components/preload';
import { SITE } from '@/lib/site';
import './globals.css';

const font = Familjen_Grotesk({ subsets: ['latin'], weight: 'variable', variable: '--font', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: 'Fleck: edit pictures and videos without uploading them', template: '%s | Fleck' },
  description: SITE.description,
  applicationName: SITE.name,
};

export const viewport: Viewport = {
  themeColor: '#f3f6f7',
};

// Everyone starts in light. Runs before first paint, so a saved dark theme never flashes light first.
const theme = `try{if(localStorage.getItem('theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}`;
// Marks example pictures once they are complete. It is here, and not in the page's code, because that may arrive later.
const pictures = `['load','error'].forEach(function(n){document.addEventListener(n,function(e){var t=e.target;if(t.dataset&&'soft' in t.dataset)t.dataset.seen=''},true)})`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={font.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        <script dangerouslySetInnerHTML={{ __html: pictures }} />
      </head>
      <body>
        {children}
        <Preload />
      </body>
    </html>
  );
}
