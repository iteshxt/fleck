import type { Metadata } from 'next';

export const SITE = {
  name: 'Fleck',
  url: 'https://fleck-app.vercel.app',
  description: 'Free tools for pictures and videos that work on your own device: remove the Gemini logo or the background, upscale with AI, resize, crop and convert. Nothing is uploaded.',
  repo: 'https://github.com/iteshxt/fleck',
  author: 'https://github.com/iteshxt',
  home: 'https://www.iteshxt.me',
} as const;

const PREVIEWS = {
  site: { url: '/share-start.jpg', alt: 'Fleck: edit pictures and videos without uploading them. A lighthouse at sunset' },
  logo: { url: '/share-logo.jpg', alt: 'Fleck: take the Gemini logo off your pictures. A cat riding a bicycle' },
  images: { url: '/share-images.jpg', alt: 'Fleck: resize, upscale and convert images. Animals on an old train' },
  background: { url: '/share-background.jpg', alt: 'Fleck: remove the background. A red apple, cut out' },
  upscaler: { url: '/share-upscaler.jpg', alt: 'Fleck: make small pictures large. A painting, blurry on one side and sharp on the other' },
} as const;

/** Title, description, and what a shared link shows. A page's preview replaces the site's as a whole, so all of it is set here. */
export function describe(path: string, title: string, description: string, preview: keyof typeof PREVIEWS = 'site'): Metadata {
  const full = title.startsWith(SITE.name) ? title : `${title} | ${SITE.name}`;
  const image = { ...PREVIEWS[preview], width: 1200, height: 630 };
  return {
    title: { absolute: full },
    description,
    alternates: { canonical: path },
    openGraph: { title: full, description, url: path, siteName: SITE.name, type: 'website', locale: 'en', images: [image] },
    twitter: { card: 'summary_large_image', title: full, description, images: [image] },
  };
}
