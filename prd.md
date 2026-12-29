# Fleck: product requirements

Status: approved, 24 December 2026

## 1. What Fleck is

Fleck is a free, open-source set of web tools for pictures and videos that work entirely on the visitor's own device. Nothing is uploaded. It began as a remover for the visible Gemini logo, which is still its first tool.

| Address | Page |
|---|---|
| `/` | Start page: drop a file, then say what to do with it. Shows every tool |
| `/logo-remover` | Removes the visible Gemini logo and clears file data (5.1 to 5.6) |
| `/images` | Image tool (5.8) |
| `/background-remover` | Background remover (5.10) |
| `/ai-upscaler` | AI upscaler (5.11) |

- **Address:** [fleck-app.vercel.app](https://fleck-app.vercel.app)
- **Licence:** MIT
- **Kind of project:** a hobby project by one developer. No ads, accounts, payments or tracking.

## 2. Who it is for

People who made an image or video in the Gemini app and want a clean copy to use in their own work. They may be on a laptop or a phone, and most will visit once, do one thing and leave.

What they need, in order:

1. Know within a few seconds what the page does and that their file stays with them.
2. Drop in a file without signing up or choosing settings.
3. See what is happening and how long it will take.
4. Check the result against the original, then save it.

## 3. Goals

| Goal | How we know it is met |
|---|---|
| The logo is gone | On original Gemini downloads, no visible trace at normal size |
| Nothing else changes | Lossless images: every pixel outside the logo box is identical |
| No damage to other pictures | If no logo is found, the picture is left exactly as it was |
| Files stay private | No request carries a file or file details off the device |
| Waiting is never a mystery | Every job shows its current step and time; video also shows the frame count and time left |
| It costs nothing to run | Static hosting only: no server functions, database or paid services |

## 4. Not in scope

- Invisible watermarks. The site talks only about the visible logo and file data, and never claims more than that.
- Logos from other AI tools, stock-photo watermarks, or other people's work.
- Google Flow and Veo downloads. They may work, but the first version is tested only with Gemini app files.
- Accounts, history, cloud storage, an API, a browser extension or a desktop app.
- Ads or payments. They would also break the terms of the free hosting plan.

## 5. Features

### 5.1 Adding files

- A "Choose files" button, plus drag and drop anywhere in the top section, plus paste.
- Images: PNG, JPEG, WebP. Up to 20 at once, 50 MB each.
- Video: MP4 or MOV, one at a time, up to 3 minutes. On phones that can save video, up to 30 seconds to start with.
- Extra files are refused with a plain reason: which file, and what to do instead.
- Choosing files does not start anything. Visitors see their files first, can take some out, and press "Clean" when ready. Files that can't be cleaned say so at this point.
- A built-in sample picture lets people try it without a file of their own.

### 5.2 Cleaning images

- Finds the logo in the usual lower-right spot, and also when the image was resized, cropped or screenshotted.
- Removes it by subtracting the exact layer of white.
- Runs a second cleaning pass by itself when a compressed file leaves specks behind. Visitors are not told about passes; they just get a clean picture.
- Saves in the same format as the original, without metadata. JPEG and WebP are re-encoded at quality 0.95; PNG stays lossless.
- If there is no logo: only the metadata is cleared and the page says so.

### 5.3 Cleaning videos

- Checks the device first (section 5.6).
- Cleans the logo area of every frame, keeps the original sound, and keeps length, frame rate and size in pixels.
- Measures how strong the logo is in every frame, so a video that goes from a solid logo to a faint one, or has scenes without one, is cleaned throughout.
- Checks the finished frames, and says so if a faint trace may show.
- If there is no logo: clears the metadata without re-encoding the video.
- Saves as MP4, without metadata.

### 5.4 Progress

- Each file has its own row with the logo as its progress indicator: all specks at the start, a solid circle when done.
- The row names the real current step, for example "Finding and removing the logo" or "Cleaning frame 126 of 240".
- Images show time taken. Video shows time left, once enough frames are done to estimate it honestly.
- A set of images shows how many are done and roughly how long is left.
- Jobs can be cancelled. Leaving the page during a job asks for confirmation.
- Progress always comes from real work. No invented delays and no fake steps.

### 5.5 Results

- The large picture on the page becomes the visitor's own, with "Hold to see the original".
- "Download" for each file, and "Download all" as a zip for more than one image.
- File names: `<original name>-fleck.<ext>`, for every tool. A file that went through Fleck before keeps its name, so it never becomes `-fleck-fleck`. Several files come as `images-fleck.zip`.
- Finished files live in memory only and are gone when the page closes.

### 5.6 Phones and older browsers

- Images work on phones from day one.
- For video, the page checks what the browser can really do instead of guessing from its name. If it can't, it says what is missing and what to do, for example: "This phone's browser can't save video. Open Fleck on a computer to clean videos. Images work here."
- Firefox can clean videos but is slower, so it shows a short note.

### 5.7 The page

One main page, in this order: header, the tool with a large picture, how it works, video, what it won't do, price, footer.

- The header spans the page at the top and gathers into a pill on scroll.
- "How it works" lets visitors subtract the white themselves with a slider.
- "What it won't do" states the practical limits plainly.
- "Price" is a joke with one true point: a slider that always returns to $0.
- The footer has a short note from Itesh, links, the note about Google, and the name very large and faint behind it.

Separate pages: About me, Privacy, Data collection, Terms, Licences. A plain "page not found" page as well.

### 5.8 Image tool

Its own page at `/images`, for the small jobs around a picture. It shares the start page's design. The logo remover stays a page about one thing.

- **Convert** between JPG, PNG and WebP. Anything the browser can open can go in. Clear parts get a colour of the visitor's choice when a picture becomes a JPG.
- **Resize** by pulling the corner, typing pixels, picking a percentage or typing one of your own. With "Keep the shape" off, the picture is cropped from the middle, never stretched.
- **Crop** by pulling any side or corner of the picture, or pick square, 4:5, 16:9 or 9:16 in the size card. What was cut off shows faintly while pulling and can be brought back. In a set, pulling crops one picture and the common shapes crop all of them. Cropping never changes the scale.
- **Convert, then download.** The result is worked out while things are changed, so its size can be named beforehand. "Convert" makes it final (and makes the rest of a set), and the button then saves it. Any change goes back to "Convert".
- **Upscale** the same way: pull the corner past the original size, or ask for more pixels or more than 100%. The result is sharper than a plain stretch but shows no detail the file doesn't hold, and past 2× the page says so. Up to 40 megapixels on a computer, 24 on a phone.
- **Stay under a file size.** Quality goes down first, and pixels only when that isn't enough. The page says when it took pixels away.
- Up to 20 images with the same settings, saved as a zip.
- A magnifier shows the finished picture's real pixels before saving.
- Saving a JPG or WebP in its own format never makes it heavier, unless pixels are added.
- New files carry no camera or location data.

### 5.9 Start page and moving between tools

- **Drop first, then choose.** A file can be chosen, dropped anywhere or pasted. The page shows it and asks "What should I do with it?", offering only tools that work with that kind of file.
- A file let go on a tool's panel goes straight into that tool.
- Files move from page to page in memory. Clean pictures can go on from the logo remover to the image tool.
- Old links to `/#how` and `/#limits` lead to the logo remover's page.

### 5.10 Background remover

- **Pictures:** a small model finds the main subject. The work starts with a button, and the result can be compared with the original.
- **Green and blue screens:** found by themselves when the edges of the picture are one strong, even colour. The colour can be picked and the strength changed. No model is loaded for this.
- **Videos** need a screen. Fleck shows one frame first, so that everything can be set before the whole video is made. The sound is kept.
- **Behind the subject:** clear, a colour, or the visitor's own picture. Clear results are PNG or WebM, the others JPEG or MP4.
- **Fix by hand:** a brush that brings parts back or erases them, with undo. The picture can be enlarged up to 12 times for fine work.
- One file at a time. Results can go on to the image tool.
- Limits it states or shows: pictures need one main subject, and thin cables or small gaps may need the brush.
- The example on the page is made by the tool itself, never by hand.
- **Ready before it's needed:** the models of this tool and the AI upscaler are loaded in the background as soon as someone opens any page, and kept in their browser. People who save data, or have a very slow connection, load it only when they need it.

### 5.11 AI upscaler

- **One picture at a time,** 2 or 4 times larger, as PNG or JPG. Clear parts stay clear in a PNG.
- It starts with a button, after the size was chosen, shows which parts are finished, says how long it will take, and can be stopped.
- **Before and after** share one picture with a line between them. It opens close up on the subject, because the new detail can't be seen on a whole picture made to fit the screen.
- **Largest picture:** 4.2 megapixels on a computer and 2 on a phone. Above 2.5 and 1 megapixels only 2 times is offered, so that the result fits into memory.
- **It must say that the detail is drawn, not recovered.** The image tool stays the place for enlarging without invented detail.
- The example on the page is a guinea pig in Michelangelo's painting, the whole scene. It is the tool's own result, and a test compares the two.
- A video upscaler was planned and dropped.

### 5.12 Light and dark

Everyone starts in light, whatever the device is set to. A switch in the header changes to dark, and the choice is remembered on that device for the next visit.

## 6. Content rules

- Every claim must be something we have measured or can show in the code. No made-up numbers, ratings, reviews or user counts.
- Plain words and short sentences. No emoji, no sparkle icons, no hype.
- Gemini and Google are named only to describe what the tool works on. "Not affiliated with Google" goes in the footer.
- Terms and the footer ask people to use Fleck on things they made or have the right to edit.

## 7. Privacy

- Files are never uploaded.
- No analytics, cookies or third-party scripts. Fonts are served from our own site.
- The theme choice is the only thing saved in the browser.
- The host, Vercel, handles ordinary web request data such as IP addresses. The Privacy page must say so.

## 8. Quality bar for launch

- Works on current Chrome, Edge, Firefox and Safari on a computer. Images also work on iPhone and Android.
- Fully usable by keyboard and screen reader, meets WCAG 2.2 AA contrast, and respects reduced motion.
- First view is quick on a phone: largest content within 2.5 seconds on a mid-range phone and 4G.
- All checks in the test plan (`techspec.md`, section 9) pass.

## 9. What we know, and what we don't

**Measured in the prototype**

- Images: logo found in 236 of 236 test images that have one, and 0 of 69 without one were changed.
- Video: 108 of 108 clips with a logo found, and 0 of 30 without one.
- All 16 real samples cleaned in Chrome and Firefox on one Linux laptop. A 10-second clip took about 3 seconds in Chrome and 8 to 16 in Firefox.
- Cleaned videos are usually 3 to 4 times larger than the original.

**Not proven yet**

- Safari, Edge, Windows and Mac. One real phone has cleaned an image and a short video on the live site (16 seconds, against 3 to 4 on a laptop); other phones are untested.
- Native 1080p or 4K Gemini videos; the ones tested were enlarged.
- A small image (1024px or less) made by Gemini itself; only shrunk copies were tested.

## 10. Risks

| Risk | What we do |
|---|---|
| Google changes the logo's shape, place or strength | The masks are data, made by a script from sample files, so they can be replaced quickly. When unsure, Fleck changes nothing |
| Larger video files annoy people | Say so before the download. |
| The free plan's bandwidth runs out | Pages are static and light; the video code loads only when a video is chosen |
| People use it on work that isn't theirs | The scope is limited to Gemini's visible logo, and the terms are clear |

## 11. Decisions

1. No visitor statistics.
2. Video has one setting, best quality.
3. The headline is "Take the Gemini logo off your pictures".

## 12. Release plan

1. **Base:** project, colours, type, logo, header, footer, light and dark.
2. **Images:** engine, progress, results, zip.
3. **Video:** engine, progress, device checks.
4. **Page:** the remaining sections and their animation.
5. **Other pages:** About, Privacy, Data collection, Terms, Licences.
6. **Hardening:** accessibility, speed, browsers and phones, then launch.
