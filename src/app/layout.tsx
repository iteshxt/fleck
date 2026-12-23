import type { Metadata, Viewport } from 'next';
import { Familjen_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import { SITE } from '@/lib/site';
import './globals.css';

const font = Familjen_Grotesk({ subsets: ['latin'], weight: 'variable', variable: '--font', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: 'Fleck: take the Gemini logo off your pictures', template: '%s | Fleck' },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: { title: 'Fleck', description: SITE.description, url: '/', siteName: SITE.name, type: 'website' },
};

export const viewport: Viewport = {
  themeColor: '#f3f6f7',
};

// Everyone starts in light. Runs before first paint, so a saved dark theme never flashes light first.
const theme = `try{if(localStorage.getItem('theme')==='dark')document.documentElement.dataset.theme='dark'}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={font.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
