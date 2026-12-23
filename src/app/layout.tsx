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
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3f6f7' },
    { media: '(prefers-color-scheme: dark)', color: '#141a1f' },
  ],
};

// Runs before first paint, so a saved theme never flashes the other one
const theme = `try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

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
