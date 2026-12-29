<div align="center">

<a href="https://fleck-app.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/fleck-dark.svg">
    <img src="public/fleck.svg" alt="Fleck logo" width="96" height="96">
  </picture>
</a>

# Fleck

### Edit pictures and videos without uploading them.

Free tools that remove the Gemini logo, resize, crop, upscale and convert.<br>
It all happens on your own device. Nothing is uploaded, and there's nothing to sign up for.

[**Open Fleck →**](https://fleck-app.vercel.app)
&nbsp;·&nbsp; [The logo remover](#the-logo-remover)
&nbsp;·&nbsp; [Features](#features)
&nbsp;·&nbsp; [Privacy](#privacy)

![Next.js](https://img.shields.io/badge/Next.js_16-1d252c?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-1d252c?style=flat-square&logo=react&logoColor=61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-1d252c?style=flat-square&logo=typescript&logoColor=3178c6)
![Uploads: none](https://img.shields.io/badge/uploads-none-33664f?style=flat-square)
![Price: free](https://img.shields.io/badge/price-%240-f0561d?style=flat-square)
[![License: MIT](https://img.shields.io/badge/license-MIT-0f4256?style=flat-square)](LICENSE)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp">
  <img src=".github/images/hero.webp" alt="The Fleck start page: a lighthouse at sunset and a bar with the button Choose a file" width="100%">
</picture>

</div>

<br>

## Why Fleck

Most online tools want you to upload your file to someone else's server before they do a small job on it. Fleck does the job in your browser instead. Drop a picture or a video, say what you need, and save the result. Your file never leaves your device.

| Tool | What it does |
| --- | --- |
| [**Logo remover**](https://fleck-app.vercel.app/logo-remover) | Takes the visible Gemini logo off images and videos, and clears hidden file data |
| [**Image tool**](https://fleck-app.vercel.app/images) | Resizes, crops, upscales and converts, or gets an image under a file size |
| [**Background remover**](https://fleck-app.vercel.app/background-remover) | Cuts out the subject of a picture, and takes green screens out of pictures and videos |
| [**AI upscaler**](https://fleck-app.vercel.app/ai-upscaler) | Makes small or blurry pictures up to 4 times larger, and draws the detail they are missing |

Tools work together: a picture that just lost its logo can go straight on to the image tool.

## The logo remover

You made a picture you love with Gemini, and there's a small white star in the corner. Cropping it cuts into your picture. Painting over it leaves a smudge. Fleck takes the logo off and brings back what was underneath.

<img src=".github/images/how-it-works.webp" alt="Three steps: choose a picture, clean it, save it" width="100%">

1. **Choose.** Pick your files or drop them in. You see them first, and nothing starts until you say so.
2. **Clean.** Press one button. You see the real step it's on and the time it takes.
3. **Save.** Hold to compare with the original, then download.

### It subtracts. It doesn't guess.

Gemini's logo is a see-through layer of white. Fleck knows how strong that white is at every point, so it can take exactly that much away and bring back what was underneath.

<img src=".github/images/before-after.webp" alt="Close-ups of dark water and a wooden table, before and after the logo was removed" width="100%">

<div align="center"><sub>Real Gemini images, zoomed in on the corner.</sub></div>

## What you can clean

| | |
| --- | --- |
| **Images** | PNG, JPEG and WebP. Up to 20 at a time, saved in the same format, together in one zip if you like. |
| **Videos** | MP4 and MOV, up to 3 minutes. Every frame is cleaned and the original sound is kept. |
| **Hidden file data** | Details such as the app, dates and places are left out of the clean copy, even when there's no logo to remove. |

<img src=".github/images/many-files.webp" alt="Three cleaned images in a list, with a button to download them all" width="100%">

## The image tool

[**The image tool**](https://fleck-app.vercel.app/images) does the small jobs around a picture. You say what you want in one sentence, and it works on your device too.

<img src=".github/images/image-tool.webp" alt="A picture on a pale grid with rulers, and a bar that reads: Make it 1344 by 756, as a JPG, under 150 KB" width="100%">

- **Convert** between JPG, PNG and WebP.
- **Resize** by pulling the corner, typing pixels or using any percentage.
- **Crop** by pulling any side, or pick a common shape.
- **Upscale** by pulling the corner past the original size. The result is sharper than a plain stretch, without made-up detail.
- **Stay under a file size**, like 200 KB for an upload form. Fleck finds the best quality that fits.

## The background remover

<img src=".github/images/background-remover.webp" alt="A red apple cut out of its picture, with lines moving outwards from its shape" width="100%">

- **Pictures:** finds the main subject and follows its edge, down to fur and railings.
- **Green and blue screens,** in pictures and videos. Fleck finds the colour itself, or you pick it.
- **Clear, a colour or your own picture** behind it. Clear pictures are PNG files, clear videos are WebM.
- **Fix it by hand** with a brush that brings parts back or erases them, zoomed in as far as you need.

## The AI upscaler

<img src=".github/images/ai-upscaler.webp" alt="A guinea pig in Michelangelo’s painting, blurry on the left of a line and sharp on the right" width="100%">

- **2 or 4 times larger.** Edges get sharp, and the blocks left by strong compression disappear.
- **It draws detail, it doesn't recover it.** What it adds looks likely, but it wasn't in the file. For a plain, honest enlargement use the image tool.
- **Compare** before and after with a line, close up or as a whole.
- **Uses the graphics chip** through WebGPU or WebGL, and the processor where neither works, which takes longer.

## Features

- **Nothing is uploaded.** Your device does all the work.
- **Honest progress.** The logo itself fills up as your file is cleaned, with the real step, the frame count and the time left.
- **Solid or see-through.** In videos, Fleck measures how strong the logo is in every single frame, so joined and extended clips come out clean too.
- **Careful by default.** If Fleck can't find the logo, it leaves your picture as it is and tells you.
- **Hold to compare.** See the original and the clean version in the same spot.
- **Resized or cropped is fine.** It also looks for the logo in pictures that were shrunk, cropped or screenshotted.
- **Light and dark.** Starts in light and remembers your choice.
- **Free.** We tried to charge you. The price slider keeps going back to $0.

<img src=".github/images/video.webp" alt="A video being cleaned, showing frame 140 of 240 and the time left" width="100%">

<div align="center">
  <br>
  <img src=".github/images/phone.webp" alt="Fleck at phone size, in light and dark" width="82%">
</div>

## Good to know

- **Use the original download** when you have it. Copies saved by chat apps can keep a faint trace.
- **Clean videos are bigger**, often 3 to 4 times, because they're saved at high quality.
- **Video works best in Chrome on a computer.** Firefox works too, but takes longer. On a phone, Fleck checks what your device can do and tells you before you start.
- **One logo only.** Fleck knows the visible Gemini logo and nothing else.

## Privacy

There are no accounts, no analytics, no ads and no cookies. Your files stay in your browser's memory and are gone when you close the page. The site also tells your browser to refuse connections to anyone else, so your files have nowhere to go.

> Use Fleck on pictures and videos you made, or have the right to edit.

## Under the hood

| Layer | Technology |
| --- | --- |
| Site | Next.js 16, React 19 and TypeScript, served as plain static pages |
| Images | Fleck's own engine, measured from real Gemini files and working pixel by pixel |
| Video | WebCodecs, built into the browser, with [Mediabunny](https://github.com/Vanilagy/mediabunny) for MP4 files |
| Speed | Web Workers, so the page stays smooth while your files are cleaned |
| Cutting out | [U²-Net](https://github.com/xuebinqin/U-2-Net) (small), run by [ONNX Runtime Web](https://github.com/microsoft/onnxruntime), with Fleck's own edge finding |
| Upscaling | [Real-ESRGAN](https://github.com/xinntao/Real-ESRGAN) (small general model), run by Fleck's own WebGPU and WebGL code, or by ONNX Runtime Web |
| Servers | None |

For the curious: the [product notes](prd.md), the [technical design](techspec.md) and the [visual design](design.md).

## Author

Built by **Itesh Tomar**: [GitHub](https://github.com/iteshxt) · [Website](https://iteshxt.me) · [Email](mailto:mail.iteshxt@gmail.com)

## License

[MIT License](LICENSE).

<sub>Fleck is not affiliated with Google. Gemini is a trademark of Google LLC.</sub>
