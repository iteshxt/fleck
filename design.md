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
| Hero title | 42 to 76px | 600 | Line height 1.02, tracking −0.035em |
| Section title | 34 to 58px | 600 | Same |
| Lead | 19px | 400 | Up to 46 characters a line |
| Body | 17px | 400 | Line height 1.55 |
| Small | 15 to 16px | 400 | Nothing smaller than 15px |
| Price | 110 to 250px | 600 | Tabular figures |
| Footer name | 40% of the width | 700 | Basalt a step lighter, cut off by the page edge |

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

- Content width up to 1240px, with 20px side margins.
- Section spacing 80 to 140px, growing with the window.
- Corners by role: 11px buttons, 14px rows, 18px drop area and panels, 22px pictures. Only the scrolled header is a pill.
- No shadow anywhere except under the header pill.
- One breakpoint at 860px. Below it, columns stack, and the picture sits under the tool.
- Touch targets are at least 44px. Nothing scrolls sideways at 360px.

## 6. Parts of the page

**Header.** Full width and transparent at the top. After 60px of scroll it gathers into a 600px pill with a blurred Sheet background. Links: How it works, Limits, Price, theme switch.

**Tool.** Title, one paragraph, drop area with the only orange button, file rows, sample link. The right side is a full-height picture that becomes the visitor's own. "Hold to see the original" compares them, by pointer or keyboard.

**Job row.** The logo as progress, file name, time, current step in words, then Download. A set of images adds one summary row with the count, time left and "Download all".

**How it works.** A real close-up on Sand. The slider subtracts white live, and going too far turns the logo dark.

**Video.** A short clip that is wiped clean halfway, and an example of the progress row, labelled as an example.

**What it won't do.** A few plain limits, each with a coloured dot.

**Price.** Black on Ember. The slider can be dragged to $99 and rolls back to $0 with a new line each time.

**Footer.** "Made by one person" with a short note from Itesh, three short lists of links, the Google note, and the giant faint name.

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
