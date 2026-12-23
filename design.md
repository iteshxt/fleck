# Fleck: design

Status: approved, 24 December 2026. The clickable preview is the reference for anything not written here.

## 1. The idea

A fleck is a tiny mark. The logo is a disc that is rough specks on one side and smooth on the other, and that is the whole product: rough becomes smooth. The same picture runs through the site as the logo, the progress indicator and the moment a logo breaks into specks and drifts away.

Everything else stays quiet so this can be the thing people remember.

**We don't do:** emoji, sparkle icons, purple gradients, glowing blobs, rows of identical cards, small all-caps labels above headings, one coloured word in a headline, several competing buttons, made-up numbers.

## 2. Colour

The names come from volcanic stone and from the lighthouse picture in the hero.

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

### Rules

- Sections are full-width fields of one colour. Going down the page: Ground, Sand, Tide, Ground, Ember, Basalt.
- One supporting colour per section, plus Ember. Never a gradient between them.
- Ember is for one main action on a view, never for body text. For small orange text use `#B93A0A` on light and `#FF8A5E` on dark.
- Colour never carries meaning alone. Done, warning and error always have words.
- Every text pair above is at least 4.5:1. The lowest are secondary text on Ember (4.6) and on Tide lift (4.7), so don't lighten those.

## 3. Type

One family: **Familjen Grotesk**, 400 to 700, with a system sans-serif as fallback.

| Role | Size | Weight | Notes |
|---|---|---|---|
| Hero title | 40 to 150px | 600 | Two lines on a computer. Follows the column width and window height |
| Section title | 34 to 100px | 600 | Line height 1.02, tracking −0.035em |
| Lead | 18 to 25px | 400 | Up to 48 characters a line |
| Body | 17 to 21px | 400 | Line height 1.55 |
| Small | 0.93 of body | 400 | Nothing smaller than 15px |
| Price | 120 to 460px | 600 | Tabular figures |
| Footer name | 37% of the width | 700 | A step lighter than Basalt, behind the text, cut off by the page edge |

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

- Everything scales with the window. Side margins are 4.2% of the width, 20 to 80px. Content stops growing at 2240px.
- On a computer, the first screen, "How it works" and "Video" are each one window tall. Nothing from the next section shows on the first screen.
- Section spacing is 13% of the window height, 92 to 160px.
- Check every change at 1920×961, 1536×730, 1366×625 and 390×844. These are real browser areas, not screen sizes.
- Corners by role: 11px buttons, 14px rows, 18px drop area and panels, 22px pictures. Only the scrolled header is a pill.
- No shadow anywhere except under the header pill.
- Below 860px, columns stack and the picture sits under the tool.
- Touch targets are at least 44px. Nothing scrolls sideways at 360px.

## 6. Parts of the page

**Header.** Full width and transparent at the top. After 60px of scroll it gathers into a 640px pill with a blurred Sheet background. Links: How it works, Limits, Price, theme switch.

**Tool.** Title, one paragraph, drop area with the only orange button, file rows, sample link. The right side is a full-height picture, two thirds as wide as the window is tall, so the whole lighthouse shows. Once files are in, it becomes the visitor's own picture and takes half the width, the title steps back, and the list scrolls inside the window. "Hold to see the original" compares them, by pointer or keyboard.

**Job row.** The logo as progress, file name, time, current step in words, then Download. A set of images adds one summary row with the count, time left and "Download all".

**How it works.** A real close-up on Sand. The slider subtracts white live, and going too far turns the logo dark.

**Video.** A short clip that is wiped clean halfway, and an example of the progress row, labelled as an example.

**What it won't do.** A few plain limits, each with a coloured dot.

**Price.** Black on Ember. The slider can be dragged to $99 and rolls back to $0 with a new line each time.

**Footer.** "Made by one person" with a short note from Itesh, three short lists of links and the Google note, with the giant faint name behind them. Under half a window tall.

**Scrollbar.** Ember on the page colour, in both themes.

**Other pages.** Same header and footer, one column, up to 68 characters a line, Ground background with one supporting colour in the title band.

## 7. Motion

- Motion shows what changed: work moving on, a logo leaving, the header changing shape. No fade-up on every section.
- Easing `cubic-bezier(.2, .8, .2, 1)`. Small responses 150 to 250ms, header 600ms, specks up to 2.2 seconds.
- Animate only transform and opacity, canvas or SVG attributes on the small mark. Aim for 60 frames a second on a mid-range phone.
- Never delay a finished result for an animation.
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
