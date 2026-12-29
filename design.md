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

**Image tool.** A place of its own, with its own look; see section 10.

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

## 10. The image tool: a cutting mat

The page is the mat that people cut paper and photos on. The picture lies on it, and the printed rulers show its real pixels, so changing the size is something you can see and pull at. It shares the header, footer and logo with the rest of Fleck, and nothing else.

| Name | Light | Dark | Used for |
|---|---|---|---|
| Mat | `#1D5A49` | `#17263F` | The whole page. Mats have two sides, so dark is the blue one |
| Print | `#F3ECC0` | `#CFE0F5` | Grid, rulers, headings |
| Cutter | `#F8D32A` | `#F8D32A` | The corner to pull and the one main button |
| Paper | `#FFFFFF` | `#22344F` | The sheet with the settings |
| Steel | `#D5DBDD` | `#9FADBD` | The file size ruler |

- **Type:** Barlow for words, Barlow Condensed for everything printed on a ruler.
- **Corners are square.** Paper, picture and buttons are cut, not moulded. The main button has one corner cut off.
- **The rulers are true.** Zero is the picture's upper left corner and the numbers are its pixels. A dashed line keeps the original size in view, on the mat around a smaller picture or on top of a larger one.
- **Pulling past the original size zooms the mat out.** The picture fills the mat, and the numbers on the rulers grow instead.
- **The percentage menu is a small card laid on the paper**: smaller, larger, original size, and a field for any other value. It opens upwards. Sizes the device can't make are dimmed.
- **File size is a steel ruler** from 10 KB to 10 MB with a slide rule's cursor on it. A small mark shows where the file is now.
- **Clear parts show the mat.** No chequered pattern.
- **The page opens with a sample on the mat**, so everything can be tried before choosing a file.
- In low windows the heading makes room for the picture.
