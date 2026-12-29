# Fleck: technical specification

Status: approved, 24 December 2026. Product rules are in `prd.md`, look and motion in `design.md`.

## 1. Summary

A static Next.js site. All image and video work runs in Web Workers in the visitor's browser. There is no server code, database or third-party request.

```
page (React)  ──file──▶  image worker:  decode ▶ find ▶ remove ▶ second pass if needed ▶ encode without metadata
              ──file──▶  video worker:  demux ▶ find ▶ measure every frame ▶ per frame: decode ▶ remove ▶ encode ▶ mux + original audio
              ◀─ step, progress, result blob ─
```

## 2. Stack

| Part | Choice | Why |
|---|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript strict | Requested. `output: 'export'` was tested with the video pipeline |
| Styling | CSS Modules and CSS custom properties | The design is custom; no utility or component library needed |
| Video container | Mediabunny 1.66 (MPL-2.0) | Reads and writes MP4, passes audio through untouched |
| Video codec | WebCodecs, H.264 | Built into browsers, no WASM to download |
| Zip | `fflate` (MIT), store only | Images are already compressed |
| Fonts | Familjen Grotesk through `next/font` | Self-hosted at build time, so no request to Google |
| Tests | Node's test runner, Playwright | Engines run in Node; full flows run in real browsers |
| Hosting | Vercel Hobby, static output | Free for non-commercial use |

Exact versions are pinned in the lockfile. The engines have no dependencies.

## 3. Project layout

```
src/
  app/                 layout, start page, one folder per tool, about, privacy, data, terms, licences, not-found
  components/          header, footer, mark, tool (drop area, job row, stage), sections
  engine/
    masks.ts           logo opacity masks (data)
    image/             engine.ts, second-pass.ts
    video/             detect, mask, restore, rebuild, edge, plane
    enlarge/           enlarge.ts
    cutout/            mask, refine, apply, key
    upscale/           network, gpu, onnx, pieces
    metadata/          PNG, JPEG, WebP and MP4 cleaning
  workers/             image.worker.ts, video.worker.ts, fit.worker.ts, enlarge.worker.ts, cutout.worker.ts, upscale.worker.ts, runtime.ts, protocol.ts, video/ (frames, encoder, colour)
  lib/                 job queue, limits, wording, download, zip, time left, logo shape
tests/unit/            engine, metadata, time and saving tests (Node)
tests/browser/         full runs in Chrome (Playwright)
scripts/               mask calibration, test clip, script policy
public/                sample picture (the lighthouse), living-room clip, icons
```

`engine/` never imports from React, the DOM or `workers/`. That keeps it testable in Node.

## 4. How removal works

Gemini blends a white shape over the picture: `seen = (1 − a) × original + a × white`. With the opacity `a` known for each pixel, the original is `(seen − a × white) / (1 − a)`.

| | Image | Video |
|---|---|---|
| Logo size | 96px (48px on images shrunk to about 1024px) | 48px at 720p |
| Distance from right and bottom | two thirds of the logo size | 96px |
| Peak opacity | 0.502 | 0.3036, rarely about 0.836 |
| White | 255 | 235 in limited-range Y, 128 in U and V |

The masks come from real files: a pure black image, and a clip fading from black to white. `scripts/calibrate` regenerates them.

### 4.1 Images

1. Try the known position, then known layouts at other scales, then a wider search.
2. Reverse the blend inside the logo box.
3. If compression left an outline or a halo, even out the outline and run the second pass, which calms fine noise inside the box down to the level just outside it. Lossless originals skip this and stay exact.
4. Never write outside the logo box. If the logo isn't found, return the input untouched.

API: `removeLogo(rgba, width, height, options?) → { found, box, confidence, opacity, method, pixels }`

### 4.2 Video

One video can hold several strengths: extending or joining clips stamps the logo again, so it can go from almost solid (6 stamps, 89% opacity) to the normal faint one (1 stamp, 30%). So every frame gets its own strength.

1. **Find:** sample 24 frames across the clip and look for the outline. If the whole clip gives no answer, try each third.
2. **Measure:** decode every frame, but copy only the logo area. Compare the brightness just inside and just outside the outline in 16 directions, and score 0 to 8 stamps. The cheapest path through all scores gives each frame its strength, so a frame that can't tell on its own (white logo on snow) follows its neighbours, and something passing behind the logo doesn't count as a change. The logo's exact white is fitted per clip.
3. **Dissolves:** where two clips fade into each other, strengths in between are measured frame by frame.
4. **Clean** each frame with its own strength. Up to 2.5 stamps the blend is reversed on the Y, U and V planes, with a light outline cleanup. Above that too little of the picture survives, so the reversed signal is combined with the surroundings and the previous frames. When the strength changes, the restored picture is carried over. Frames without a logo are not touched.
5. **Second look:** after reversing, fine specks are calmed down to the level of the surroundings. It never made a test clip worse. Evening out light or dark patches was tried as well and dropped: it mistook real shadows for leftovers.
6. **Check:** in every finished frame, a step in brightness that is the same all around the outline counts as a visible trace. If that is so in more than 5% of the frames, the page says that a faint trace may show.

Frames must be processed in display order.

API: `findLogo(samples)`, `new StrengthMeter(found, width, height)` with `add(frame)` and `solve()`, `createFrameRemover(...)` with `process(frame)` and `leftover()`

Measured on 22 random videos made after the engine was finished (2 to 5 parts of 0 to 8 stamps, cuts and dissolves, three sizes, different compression): frames with a visible trace went from 58% with one strength per clip to 0.2%. On 43 clips with one steady strength, every frame was measured correctly and none came out worse.

### 4.3 Metadata

- **Changed images:** the canvas writes a fresh file with pixels only.
- **Unchanged images:** the chunk cleaner removes C2PA, EXIF, XMP, IPTC and text, and keeps the colour profile and orientation.
- **Video:** a fresh MP4 with no `uuid`, `udta` or `meta` boxes, zeroed dates, and library and encoder names blanked.

### 4.4 Image tool

Separate from the engines above: `src/lib/fit.ts` holds the sums, `src/workers/fit.worker.ts` decodes, draws and encodes on an `OffscreenCanvas`, and `src/lib/bench.ts` keeps the state.

- A crop belongs to one picture and is kept in whole pixels of the original. The worker cuts from the original each time, so cropping and undoing never cost quality.
- Large reductions go by halves before the last step, so fine lines don't break up.
- Enlarging has its own engine, `src/engine/enlarge/`. It stretches with a Lanczos filter, shrinks the result again, compares that with the original and corrects the difference, twice. Each pixel is kept close to the range of its neighbours, so edges get no pale rims.
- On 9 real pictures, shrunk by half and enlarged again, the result is on average 1.3 dB closer to the real one than a plain stretch and 0.45 dB closer than bicubic. At 4× the gain is 0.7 and 0.25 dB, which is hard to see.
- It works in strips of 192 rows. From 2 megapixels up, up to 4 workers (`enlarge.worker.ts`) share them. A 16 megapixel result takes about 6 seconds on the development laptop, saving included.
- To fit a size: try quality 0.92, then 0.45. If the second fits, six halvings of that range find the best quality. If not, shrink the picture by the square root of the excess and search again from 0.6. PNG has no quality, so it can only shrink.
- 1 KB counts as 1000 bytes, so a file is within the limit whichever way a form counts.
- Every request has a ticket. A newer one makes the older one stop at its next step.
- A browser that can't write WebP hands back a PNG without an error, so the worker tests this once and the page switches the option off.

### 4.5 Background remover

Engine in `src/engine/cutout/`, worker `cutout.worker.ts`, state in `src/lib/cutout.ts`.

**Finding the subject**

1. The model (`u2netp`, 4.6 MB) sees the whole picture at 320 × 320.
2. It looks again at only the part where it found something. Where the two answers differ, the surer one counts more. This closes holes and brings back parts the first look missed.
3. Doubtful islands are dropped.
4. A guided filter moves the rough mask to the picture's own edges. It is worked out on a copy of at most 1100 pixels and applied at full size.
5. Along the edge, the subject's own colour replaces what shone through from behind.

We compared it with a ten times larger model (`silueta`, 44 MB) on our samples. The small one was as good and kept more of the subject in two of them. On the development laptop a picture takes about 4 seconds.

**Screens** need no model. A pixel is as clear as it is green (or blue), measured against the colour of the screen and the brightness of the pixel. Its share of green is then taken out of its colour. On a test picture with uneven light, noise and JPEG compression, 0.4% or less of the subject was lost and no screen was left. It takes about 8 ms for one megapixel. Skies and lawns are told apart by how pale or uneven they are.

**Videos** go through Mediabunny frame by frame. Clear ones are VP9 in WebM with a separate alpha track, the others H.264 in MP4.

**The runtime** is copied from the `onnxruntime-web` package into `public/runtime/` before every build and loaded outside the bundle, because it starts its own workers. It uses several cores only on pages cut off from other sites, so `vercel.json` sends the two `Cross-Origin` headers. Without them it still works, on one core.

**Loading early.** The model (4.6 MB), the packed runtime (3.8 MB) and the AI upscaler's model (2.4 MB) are 10.8 MB together. `preload.tsx` fetches them on every page once the page itself has loaded, except when the browser asks to save data or reports a 2G connection. `src/lib/model-files.ts` keeps them in Cache Storage, because browsers may refuse to keep files this large in their normal cache: Chrome loaded the 14.8 MB runtime again on every visit. A lock for each file makes the page and the workers share one download. The worker starts the model when the background remover opens. The names carry a version, and older versions are deleted.

Times for one picture on the development laptop, with the connection held at 20 Mbit/s:

| | Time |
| --- | --- |
| Picture chosen at once, nothing loaded | 8.1 to 8.6 s |
| Chosen on the start page after loading | 4.8 to 5.3 s |
| Next visit | 3.9 s |

### 4.6 AI upscaler

Engine in `src/engine/upscale/`, worker `upscale.worker.ts`, state in `src/lib/upscale.ts`.

**The network** is Real-ESRGAN's small general model (`realesr-general-x4v3`): 34 convolutions of 3 × 3 over 64 channels, always 4 times. We turned the official file into plain 16-bit numbers (2.4 MB). It was compared on six crops of our samples, shrunk to a quarter and saved as JPEG:

- PULSE (1.4 MB) kept the blocks of the JPEG and sharpened them.
- Mixing in the version that smooths less, as its authors suggest, left a pattern that repeats every 4 pixels, up to 170 times stronger than its surroundings. The unmixed model has none.

**Three ways to run it,** with the same numbers:

- **Graphics chip:** `gpu.ts` holds three small WebGPU programs, for the first, middle and last layers. The ready-made WebGPU runtime failed on this network and would have added 7 MB. The result differs from the processor's by at most half a colour step before rounding.
- **The same chip through WebGL:** `gl.ts`, for browsers without WebGPU. That includes Chrome on Linux when it is started with `--ozone-platform=x11`. The numbers lie in texture layers, and each layer of the network takes four drawing steps. With 16-bit textures the result is on average 0.3 and at most 3 of 255 steps away from the processor's. On the development laptop it is about twice as fast as our WebGPU programs (2.0 against 3.9 s for a megapixel), but it needs about 4 s to get ready the first time.
- **Processor:** `onnx.ts` writes the network as an ONNX file in memory for the runtime from 4.5. It uses half of the cores the browser counts, at most 6, which was fastest. It is used when neither way to the chip works, when the browser only imitates one, and when the chip gives up halfway. The worker tries WebGPU, then WebGL, then the processor, and writes to the console why one was passed over.

**In pieces** of at most 320 × 320, fitted to the picture so that as little as possible is worked out twice. Neighbours overlap by 24 pixels on each side; there they differ by at most 2 of 255.

**Holding the colours.** The network likes contrast and darkens some places. The result is shrunk back, compared with the original, and what is off over several pixels is added back. That brought every one of the 12 test pictures closer to the truth, by 0.1 to 0.9 dB.

**Clear parts:** clear pixels first take the colour next to them, so no dark rim is drawn. The clearness itself is enlarged smoothly.

Times on the development laptop, on the built site with the model loaded:

| Picture | Graphics chip (GTX 1650) | Processor only (6 cores) |
| --- | --- | --- |
| 336 × 189 | 0.7 s | 3.5 s |
| 672 × 378 | 1.5 s | 12 s |
| 1344 × 756 | 5.5 s | 51 s |
| 2000 × 1125 | 12.5 s | not measured |

### 4.7 Moving files between pages

`src/lib/tools.ts` lists every tool once: the menu, footer, start page and sitemap read it. Setting `ready` there is what opens a tool. `src/lib/hand-over.ts` puts files into a tool's list (`queue` or `bench`). Both lists live outside React, and links between pages don't load the site again, so the files are simply still there.

## 5. Video encoding

- H.264, variable bitrate at 4 times the source, key frame at least every 5 seconds.
- Force a key frame where the source packet is over 4 times the average size. Without it, Chrome smears the first frames after a cut.
- Keep the source's colour tags. Copy audio packets as they are.
- Frames arrive as I420 in Chrome and BGRX in Firefox. Convert to I420 with the video's own matrix. NV12 is handled but has never been seen in tests.
- On Android, frames can arrive as RGB labelled full range. For a video without colour tags, treat it as limited-range BT.709 or the brightness shifts.
- Keep only the lower-right part of the 24 sample frames. Detection gives the same result with a third to a half of the memory.
- Restart the worker when it has been silent for 45 seconds.
- Reuse one frame buffer. Close every `VideoFrame` as soon as it is copied.
- Stop with a clear message when the file is incomplete.

## 6. Workers and jobs

- One worker for images and one for video, created on first use. Mediabunny loads only with the video worker.
- Messages are typed in `protocol.ts`: a request with the job id and file, then `step`, `progress`, `done` or `error`.
- **States:** ready, waiting, working, done or failed. Size, length and device checks run while a file is ready, before the visitor starts.
- **Queue:** images run one at a time on phones and two at a time on computers. Video runs alone.
- **Time left:** a moving average of recent frames, shown after at least 10 frames and half a second, and never jumping upwards by more than it must.
- **Cancel** ends the worker, which frees its memory at once. **Errors** carry a code; the page owns the wording (`lib/words.ts`).
- Object URLs are revoked when a job is removed or replaced.

## 7. Device checks

Run in the worker, by capability and never by browser name:

1. `VideoDecoder` and `VideoEncoder` exist.
2. The file's own codec can be decoded: `VideoDecoder.isConfigSupported`.
3. H.264 can be encoded at the file's size: `VideoEncoder.isConfigSupported`.

Outcomes: full support; images and metadata only, with the reason; or not supported at all. Because some Safari versions report support and then never produce a frame, a phone or Safari also has to pass a real 12-frame test encode at the video's size within 4 seconds. High profile is tried first, then Baseline, and the winner is used.

| | Computer | Phone |
|---|---|---|
| Image | 50 MB, 40 megapixels | 50 MB, 24 megapixels |
| Video | 3 minutes | 30 seconds, up to 1080p, 100 MB |

The phone numbers are cautious starting points. One real phone has passed with an image and a short video, about four times slower than a laptop.

## 8. Site rules

- `output: 'export'`: no server functions, middleware or image optimiser.
- Security headers come from `vercel.json`. The part that matters most is `connect-src 'self' blob:`: the browser refuses to send data to anyone else, which backs up the "nothing is uploaded" claim. It is a header, so it covers the workers too.
- **The development server** sends the two `Cross-Origin` headers too (`next.config.ts`). Without them everything on the processor runs on one core, and localhost is much slower than the live site.
- **Shared links** show `share-*.jpg`, one for each tool and one for the rest. They are screenshots of the pages themselves at 1200 × 630, without the controls. A changed picture needs a new name, because other sites keep them.
- **Example pictures** are in the page twice (`soft-image.tsx`): as a blurred preview of about 1 KB (`lib/previews.ts`, made from the picture at 32 pixels wide), and as the real file, asked for first. A short script in the page's head marks a picture as soon as it is complete, so it fades in even before the page's code has loaded. Browsers keep pictures for a day; a changed picture needs a new name.
- **Scripts live in a folder named after the headers** (`/a-…/_next/`, from `scripts/asset-folder.mjs`; `scripts/move-assets.mjs` moves them there after the build). Browsers keep scripts for a year together with the headers they came with, and refuse to start a kept worker that lacks the `Cross-Origin` ones. When those headers were added, every tool failed for people who had been here before. New headers now give every script a new address. Next's `deploymentId` would do the same, but then every step to another page reloads the site and loses the visitor's files.
- Next's static pages contain small inline scripts that change with every build. `scripts/add-script-policy.mjs` runs after the build and gives each page a policy that allows exactly its own scripts.
- Theme is set before first paint by a tiny inline script.
- Speed budget: first load under 200 KB of compressed JavaScript; images use modern formats and fixed sizes.
- Mediabunny's licence notice is stripped by the Next bundle, so the Licences page lists it with a link to its source.

## 9. Tests

| Level | What it checks |
|---|---|
| Engine | Detection, no false positives, error against known originals, nothing changed outside the box |
| Metadata | Output parsed again: no leftovers, same pixels, orientation and colour profile kept |
| Browser | Full image and video runs in Chrome, Firefox and WebKit: frame count, timestamps, identical audio, no metadata |
| Privacy | A full run makes no request beyond the site's own files |
| Page | Keyboard use, screen reader names, contrast, reduced motion, 360px width |

The repository holds only small generated fixtures. The larger sample set stays on the developer's machine and runs with the same commands when present.

## 10. Known limits

- Heavily compressed or tiny copies can keep a faint trace. Below about 14px the logo is not found.
- A logo in an unusual place is missed about 2 to 3% of the time. The picture is then left alone.
- Fine detail under the bright logo is estimated, not recovered.
- Video output is held in memory: about 430 MB for 3 minutes at 720p in Chrome.
- A strength that lasts less than about half a second can be missed. From 6 stamps up, the count can be off by one, which rarely shows.
- Measuring needs a second decode, which makes cleaning about 10% slower on a computer.

## 11. Before launch

- Move the engines from the prototype and keep their tests passing with the same results.
- Test Safari, Edge, Windows and Mac, and more phones.
- Adjust the phone limits from those tests.
