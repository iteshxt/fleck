import { enlarge, type Area, type Raster } from '../engine/enlarge/enlarge.ts';

export interface EnlargeRequest { source: Raster; area: Area; width: number; height: number; tops: number[] }

const scope = self as unknown as DedicatedWorkerGlobalScope;

// One share of the strips. The worker that asked ends this one when it is done or no longer needed.
scope.onmessage = ({ data: { source, area, width, height, tops } }: MessageEvent<EnlargeRequest>) => {
  for (const strip of enlarge(source, area, width, height, tops)) scope.postMessage(strip, [strip.data.buffer]);
};
