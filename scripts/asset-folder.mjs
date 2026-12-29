import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** The folder for scripts, styles and fonts. Its name follows the headers in vercel.json. */
export const assetFolder = () => `a-${createHash('sha256').update(JSON.stringify(JSON.parse(readFileSync('vercel.json', 'utf8')).headers)).digest('hex').slice(0, 10)}`;
