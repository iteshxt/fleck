# Fleck: design

Status: approved, 24 December 2026. The clickable preview is the reference for anything not written here.

## 1. The idea

A fleck is a tiny mark. The logo is a disc that is rough specks on one side and smooth on the other, and that is the whole product: rough becomes smooth. The same picture runs through the site as the logo, the progress indicator and the moment a logo breaks into specks and drifts away.

Everything else stays quiet so this can be the thing people remember.

**We don't do:** emoji, sparkle icons, purple gradients, glowing blobs, rows of identical cards, small all-caps labels above headings, one coloured word in a headline, several competing buttons, made-up numbers.

## 2. Colour

The names come from volcanic stone and the sea around it.

### Core

| Name | Light | Dark | Used for |
|---|---|---|---|
| Ground | `#F3F6F7` | `#141A1F` | Page background |
| Sheet | `#FFFFFF` | `#1D252C` | Drop area, job rows, header pill |
| Ink | `#1D252C` | `#EEF2F4` | Text, solid half of the logo |
| Soft | `#53626E` | `#A3B1BC` | Secondary text |
| Line | `#CBD5DB` | `#35424D` | Borders, slider tracks |
| Ember | `#F0561D` | `#FF6B35` | Main button, specks, price section |
| Basalt | `#1D252C` | `#1D252C` | Footer |

### Supporting

| Name | Light | Dark | Used for |
|---|---|---|---|
| Sand | `#F0D6B8` | `#33291F` | "How it works" background |
| Tide | `#0F4256` | `#0C3445` | Video section background |
| Tide lift | `#1A566D` | `#15475C` | Panels on Tide |
| Sulphur | `#F4C95D` | `#F4C95D` | Specks on Tide, warnings, slider knob on dark sand |
| Lichen | `#33664F` | `#8FC2AA` | Done, success |
| Dusk | `#7B4A68` | `#C795B2` | Small markers, About page |

Text on coloured sections: `#66502F` / `#CDB594` on Sand, `#A9CBD6` on Tide, `#3A1708` for secondary text on Ember, `#1D1009` for buttons and headings on Ember.

### Behind the first screen

The oversized logo uses its own pale pair: `#E5ECF0` and `#F9D9CA` on light, `#1A2229` and `#38271F` on dark.

### Rules

- The page ground runs all the way down. Colour comes in objects on it: a Sand panel, one full-width Tide band, an Ember panel, then the Basalt footer.
- One supporting colour per section, plus Ember. Never a gradient between them.
- Ember is for one main action on a view, never for body text. For small orange text use `#B93A0A` on light and `#FF8A5E` on dark.
- Colour never carries meaning alone. Done, warning and error always have words.
- Every text pair above is at least 4.5:1. The lowest are secondary text on Ember (4.6) and on Tide lift (4.7), so don't lighten those.

## 3. Type

One family: **Familjen Grotesk**, 400 to 700, with a system sans-serif as fallback.

| Role | Size | Weight | Notes |
|---|---|---|---|
| Hero title | 34 to 62px | 600 | One line on a computer, always narrower than the picture |
| Section title | 32 to 50px | 600 | Line height 1.06, tracking −0.035em |
| Lead | 17 to 19px | 400 | Two or three balanced lines |
| Body | 17px | 400 | Line height 1.55 |
| Small | 15 to 16px | 400 | Nothing smaller than 15px |
| Price | 130 to 240px | 600 | Tabular figures, small raised dollar sign |
| Footer name | 27% of the width | 700 | A step lighter than Basalt, behind the text, cut off by the page edge |

Sentence case everywhere. Numbers that change use tabular figures so they don't jump.

## 4. Logo

- **Shape:** a disc of 100 units. Left of the seam it is solid; right of it are 64 specks on a sunflower spiral, shrinking with distance.
- **Files:** light, dark, one-colour, and a small version with 22 specks. Use 30 specks in the header and the small version at 24px and below.
- **Wordmark:** "Fleck" in Familjen Grotesk 600, tracking −0.04em, 11px from the mark.
- **Space around it:** at least a quarter of its width.
- **Don't** tilt it, outline it, add a shadow, recolour the solid half with Ember, or place it near Google's logos.

### Its states

| State | What happens |
|---|---|
| Page load | Specks gather, then the seam moves to the middle |
| Hover | Specks puff outwards and return |
| Header becomes a pill | One short puff |
| Working | The seam follows real progress from left to right |
| Done | Solid circle, turning Lichen |
| Failed | Stops where it was; the row explains why |

## 5. Layout

The page is centred and calm. Each section has one object in the middle and enough ground around it to breathe. Text stays at reading size; the pictures do the talking.

- Content is up to 1240px wide, or 58% of very wide windows. The first screen's picture and the header line up at 1000px.
- The first screen is exactly one window tall. The picture takes the height the words leave.
- Section spacing is 9% of the width, 88 to 152px.
- **The dock:** controls sit in a bar that overlaps the lower edge of the picture they belong to. The tool and the video section share this shape.
- Corners: 32px panels, 26px pictures, 20px docks, 12px buttons. Only the scrolled header is a pill.
- Shadows only under the picture on the first screen, the docks and the header pill.
- Below 860px, columns stack. Touch targets are at least 44px. Nothing scrolls sideways at 360px.
- Check every change at 1920×961, 1536×730, 1366×625 and 390×844. These are real browser areas, not screen sizes.

## 6. Parts of the page

**Header.** Its own row on the page ground, never over a picture, as wide as the picture below. After 60px of scroll it gathers into a 600px pill with a blurred Sheet background. Links: How it works, Limits, Price, theme switch.

**First screen.** Title, two lines of text, then the workbench: a wide picture of a lighthouse at sunset, with the dock on its lower edge holding the only orange button. Behind it all is the logo, larger than the picture and very pale. Files can be dropped anywhere on it.

**With files in.** Choosing files never starts the work.

1. **Ready:** the frame takes the shape of the visitor's picture and the dock moves below it. The dock shows the name, the size and "Clean it". Several files open a list beside the picture, where each can be viewed or removed, and the button says "Clean all 3".
2. **Working:** progress, current step, time and Cancel, in the same place.
3. **Done:** Download, or "Download all". "Hold to see the original" sits under the dock.

Nothing may cover the visitor's own picture, above all not the lower-right corner. In short windows and on phones, the introduction makes room for the picture once files are in.

**How it works.** A Sand panel: words and slider on the left, a real close-up running to the panel's edge on the right. The slider subtracts white live, and going too far turns the logo dark.

**Video.** The one dark band. A short clip that is wiped clean halfway, with an example of the progress docked to it, labelled as an example.

**What it won't do.** Four plain limits in two columns, each with a coloured dot. No panel.

**Price.** An Ember panel like a till display: one big number with a slider under it. It can be dragged to $99 and rolls back to $0 with a new line each time.

**Footer.** "Made by one person" with a short note from Itesh, three short lists of links and the Google note, with the giant faint name behind them. About a third of a window tall.

**Scrollbar.** Ember on the page colour, in both themes.

**Other pages.** Same header and footer. Up to 960px wide, headings on the left with their text beside them, a thin line above each.

**About me.** A letter in the first person: one column, no headings or cards, projects as links inside the sentences, and a signature. The large logo floats beside it on wide windows.

**Image tool.** The same frame with other controls; see section 10.

## 7. Motion

- Motion shows what changed: work moving on, a logo leaving, the header changing shape. No fade-up on every section.
- Easing `cubic-bezier(.2, .8, .2, 1)`. Small responses 150 to 250ms, header 600ms, specks up to 2.2 seconds.
- Animate only transform and opacity, canvas or SVG attributes on the small mark. Aim for 60 frames a second on a mid-range phone.
- Never delay a finished result for an animation.
- **The large logo behind the first screen never sits still.** Each bubble floats on its own small path, and every 14 seconds they all drift out and gather again. While files are being cleaned, the solid part grows with the real progress. It runs at 30 frames a second when idle and stops when it is off screen.
- With reduced motion, everything jumps to its end state, the clip shows controls and does not autoplay, and specks don't fly.

To polish while building: the header's change of shape, the specks when several files finish close together, and the seam on slow videos.

## 8. Words

- Short, plain and specific. Say what happens to the visitor's file.
- Same name for the same thing: "logo", "file data", "clean", "original".
- Errors say what went wrong and what to do: "This file could not be opened. Try the original PNG or JPEG."
- Dry humour belongs in the Price section only.

## 9. Accessibility

- Visible focus: 3px Ember outline, or dark on Ember.
- The mark is hidden from screen readers; the row's words carry the progress, announced at each step rather than each frame.
- All sliders and "Hold to see the original" work from the keyboard.
- The page works at 200% zoom and in both themes.

## 10. More tools, one language

Every tool page is built like the start page, so Fleck stays one site however many tools it gets. A new page changes the controls, not the look.

- **Each page has its own background**, made from the same dots, circles and pale colours, and tied to what the tool does:
  - Start page: the large moving logo.
  - Logo remover: the dots of a printed picture, calm in the middle and larger towards the edges, waving slowly. Cleaning wipes them away from left to right with the real progress, with an Ember band where the work is, until the page is clean.
  - Image tool: the plain grid of the mat. When "Convert" is pressed, every crossing lets go of its neighbours and draws in to a small shape: a dot for JPG, a square for PNG, a diamond for WebP. A change brings the grid back.
  - Background remover: ripples around the picture. While Fleck works, warm waves run outwards through them. In the end they take the shape of what was cut out, slow down, and keep a little of the colour.
  - AI upscaler: the page as large, pale pixels. Where the work is they split into finer ones and turn warm, as far as the real progress goes. In the end the page is fine-grained, and a few pixels keep the colour.
  - **Quiet by rule** (`src/lib/quiet.ts`): nothing around the picture in the middle, everything in the corners, on the same curve for all tools. The warm colour is always the logo remover's pale orange (`#F8C3AC`, dark `#6B3622`), never full Ember. Each background has three states: waiting, working, done.
- **Same parts:** header, colours, typeface, footer, one large object in the middle, the white bar on its lower edge with the only orange button, and one quiet line below.
- **Same behaviour:** a sample to try, files dropped anywhere, nothing covering the visitor's picture, honest progress, and an introduction that makes room in short windows.
- The header names the tools and underlines the page's own. On phones one menu, "All tools", takes their place.
- **The tools menu** lists every tool with a few words on what it does. It has two columns (one on phones) and the same frosted glass as the header's pill, a little denser for the small text. It opens under the mouse, and with a tap or the keyboard. On the start page and the text pages it is called "Tools".

### Start page

- The first screen is the frame of the tool pages. Once a file is in, the bar asks what to do with it.
- Below it, every tool is a panel that shows what it does, each with the picture of its own page: Tide with the logo breaking into specks, the mat with the train growing and shrinking, Sand with an apple cut out of its picture, pale plum with a line that sharpens a guinea pig. Panels differ in size and colour.
- Then the promise about files, the price slider and the footer.

### Starting the work

- Choosing a file never starts anything. One orange button does: "Clean it", "Convert", "Remove the background" or "Remove the screen", "Upscale it". Then it becomes "Download".
- Someone who already chose the job on the start page, or pressed a "Nothing to hand?" link, isn't asked twice.
- The button gets the focus, so Enter is enough, but the page never jumps to it.

### Sections below a tool

Every tool page tells its story in the same order, with the same parts (`src/components/sections/`):

1. **A light panel that explains it,** with something to try: the logo's white taken away by hand, the three steps of cutting out, the same face as pixels, enlarged and drawn, or three file formats side by side. Sand, or pale plum for the AI upscaler.
2. **A dark band** in Tide: a heading, one large picture, and a small bar docked to it with the only control.
3. **"What it won't do":** four honest answers with a coloured dot each.

Everything shown there is real: made by the tool itself, or measured. The numbers stay next to the code that shows them.

### Example pictures

- **Each page has its own:** the lighthouse on the start page, a cat on a bicycle on the logo remover, animals on a train in the image tool, an apple on the background remover, and a guinea pig in Michelangelo's painting on the AI upscaler. They suit the job: many small scenes to crop, one clear thing to cut out.
- An example is never missing or half there. A soft, blurred version comes with the page itself, and the picture fades in over it in one piece.
- Its frame has its final size from the start, so nothing moves.

### AI upscaler

- Before and after are one picture with a white line between them that can be pulled. The labels "Before" and "After" step aside when the line reaches them.
- While it works, the unfinished part of the picture lies in shade and the finished pieces light up. That is the real progress.

### Background remover

- A cut-out has no frame, box or chequered pattern: the page itself shows through.
- The settings are a sentence here too: "Take away the background, leave it clear."
- While fixing by hand, what was taken away stays faintly visible so it can be found again. The brush is a ring, dashed when it erases. It waits in the middle of the picture while the pointer is elsewhere, so its size can be seen while the slider moves. A short line on the picture says to paint, until the first stroke.
- **Zoom** sits on the picture's upper right: the wheel, two fingers, the buttons, or + − 0. The brush keeps its size on the screen, so closer means finer. "Move" stands next to "Bring back" and "Erase" and brings the picture closer first if it is shown whole. The space bar, the middle button and two fingers move it too.

### Image tool

- **The page is the mat**, from the top down to the footer: the pale shade with one light grid in the page colour, and nothing else. No frame, no second grid, no other marks. Everything lies on it.
- The moving logo belongs to the start page only. Here the grid itself is the background.
- **The rulers are true.** Zero is the picture's upper left corner and the numbers are its pixels. An Ember mark on each ruler shows where the picture ends. A dashed line keeps the original size in view.
- **The logo is the corner to pull**, turned so that its specks point outwards. Past the original size the mat zooms out and the numbers grow instead. A small tag shows the size while pulling.
- **Things catch where people want to stop.** The corner holds on at the original size, with an Ember ring and the words "original size", and the sliders hold at their marks. It is a little resistance, never a jump: after the catch the movement catches up, and every value in between can be reached. Arrow keys aren't held back. Phones that can give a short tap.
- **Every side has a small white grip** for cropping, and the whole side can be grabbed. While one is pulled it turns Ember and the rest of the original shows faintly around the picture.
- **The settings are one sentence:** "Make it 1344 × 756, as a JPG, under 60 KB." Each orange word opens a card above it with a field, a slider and common choices. On phones the card is as wide as the bar.
- With several images, the sentence says what is true for all of them ("50% of their size"), and small pictures on the right switch between them. On phones they sit above the mat.
- Clear parts of a picture show the mat. No chequered pattern.
- **Which format to pick:** a Sand panel where every speck is 20 KB, so the difference can be seen.
