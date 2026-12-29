import type { Metadata } from 'next';

export const SITE = {
  name: 'Fleck',
  url: 'https://fleck-app.vercel.app',
  description: 'Remove the visible Gemini logo from your images and videos, and clear hidden file data. It all happens on your device.',
  repo: 'https://github.com/iteshxt/fleck',
  author: 'https://github.com/iteshxt',
} as const;

const PREVIEWS = {
  logo: { url: '/preview.jpg', alt: 'Fleck: take the Gemini logo off your pictures' },
  images: { url: '/preview-images.jpg', alt: 'Fleck: resize, upscale and convert images' },
} as const;

/** Title, description, and what a shared link shows. A page's preview replaces the site's as a whole, so all of it is set here. */
export function describe(path: string, title: string, description: string, preview: keyof typeof PREVIEWS = 'logo'): Metadata {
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
