// Runs after the build. Next writes the scripts to _next, but the pages look for them in the folder from asset-folder.mjs.
import { mkdir, rename } from 'node:fs/promises';
import { assetFolder } from './asset-folder.mjs';

await mkdir(`out/${assetFolder()}`, { recursive: true });
await rename('out/_next', `out/${assetFolder()}/_next`);
