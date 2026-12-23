<img src="public/fleck.svg" width="72" alt="">

# Fleck

Fleck removes the visible Gemini logo from images and videos and clears hidden file data. Everything happens in your browser. Nothing is uploaded.

It works on files you made in the Gemini app: PNG, JPEG, WebP, MP4 and MOV.

## How it works

The logo is a see-through layer of white, always blended in the same way:

```
seen = (1 - a) * original + a * white
```

Once `a` is known for every pixel, the original can be worked out instead of guessed. The masks in `src/engine/masks.ts` hold those values, measured from real files. For video, the same sum runs on every frame, and the sound is copied as it is. If Fleck can't find the logo, it leaves the picture alone.

More detail is in [techspec.md](techspec.md), with the product and design notes in [prd.md](prd.md) and [design.md](design.md).

## Run it

You need Node 24 or newer.

```bash
npm install
npm run dev
```

`npm run build` writes a fully static site to `out/`. There is no server code.

## Test it

```bash
npm test
npm run build
npm run test:browser
```

The browser tests use the Chrome installed on your computer.

## Good to know

- Original downloads give the best result. Heavily compressed copies can keep a faint trace.
- Cleaned videos are often 3 to 4 times larger, because they are saved at high quality.
- Video needs a browser that can save H.264, such as current Chrome or Edge. Firefox works but is slower.

## Licence

[MIT](LICENSE). Fleck uses [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0) for video files.

Fleck is not affiliated with Google. Gemini is a trademark of Google LLC. Use it on pictures and videos you made or have the right to edit.
