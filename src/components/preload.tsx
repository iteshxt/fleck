'use client';

import { useEffect } from 'react';
import { ALL_FILES, getFiles, tidy } from '@/lib/model-files';

/**
 * Loads the models while the visitor looks around, so that the AI tools start at once. It waits until the page itself is
 * there, and stays away from people who save data.
 */
export function Preload() {
  useEffect(() => {
    const link = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (link?.saveData || /2g/.test(link?.effectiveType ?? '')) return;
    const begin = () => void tidy().then(() => getFiles(ALL_FILES)).catch(() => {});
    const soon = () => ('requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 2000 }) : setTimeout(begin, 600));
    if (document.readyState === 'complete') soon();
    else addEventListener('load', soon, { once: true });
    return () => removeEventListener('load', soon);
  }, []);
  return null;
}
