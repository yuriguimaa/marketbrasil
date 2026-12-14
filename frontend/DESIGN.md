---
name: MarketBrasil
description: B3, US and crypto markets in one dark, dense panel built for the advisor-client conversation.
colors:
  ground: "#0b0e13"
  panel: "#141922"
  panel-raised: "#181e28"
  hover: "#1c2330"
  border: "#222a37"
  border-soft: "#1a212c"
  text: "#e7eaf0"
  text-secondary: "#a0a8b6"
  text-muted: "#7d8697"
  signal-blue: "#4c8dff"
  signal-blue-hover: "#5b98ff"
  gain-green: "#1fbf75"
  loss-red: "#ef4552"
  market-br: "#e9b949"
  market-us: "#6ea8fe"
  market-crypto: "#b394f7"
  warn: "#e9b949"
typography:
  page-title:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    letterSpacing: "-0.015em"
  price:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    letterSpacing: "-0.01em"
    fontFeature: "'tnum' 1, 'cv11' 1"
  panel-title:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    letterSpacing: "-0.005em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "'tnum' 1, 'cv11' 1"
  control:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    letterSpacing: "0.04em"
  tag:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "10.5px"
    fontWeight: 600
    letterSpacing: "0.02em"
rounded:
  xs: "4px"
  chip: "5px"
  sm: "6px"
  md: "8px"
  lg: "10px"
  pill: "999px"
spacing:
  grid-gap: "12px"
  panel-x: "14px"
  content-y: "18px"
  content-x: "20px"
components:
  button:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.text}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "0 12px"
    height: "30px"
  button-hover:
    backgroundColor: "{colors.hover}"
  button-primary:
    backgroundColor: "{colors.signal-blue}"
    textColor: "#ffffff"
    rounded: "{rounded.sm}"
    height: "30px"
  button-primary-hover:
    backgroundColor: "{colors.signal-blue-hover}"
  input:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.text}"
    typography: "{typography.control}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "30px"
  chip:
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.chip}"
    padding: "0 8px"
    height: "24px"
  chip-on:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.text}"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.md}"
  market-card:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.md}"
    padding: "10px 12px 8px"
  nav-item:
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.sm}"
    padding: "0 10px"
    height: "32px"
  nav-item-active:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.text}"
  tag:
    backgroundColor: "{colors.panel-raised}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.tag}"
    rounded: "{rounded.xs}"
    padding: "0 6px"
    height: "18px"
---

# Design System: MarketBrasil

## Overview

**Creative North Star: "O Painel do Assessor"**

MarketBrasil is the screen an investment advisor turns toward a client. It has to be dense enough for the advisor to answer any market question without leaving the page, and calm enough that the client reads it at a glance. Numbers lead; everything else (chrome, labels, color) steps back so prices, changes and sources carry the page.

The surface is a dark, flat stack of tonal panels on a near-black ground, set in one typeface with tabular figures. Color is spent almost entirely on meaning: green for gain, red for loss, signal blue for the one thing you can act on, and a fixed hue per market. Motion is short and purposeful: a quote flashes when it changes, a page rises in once, a card shows it can be picked.

It must never read as a flashy crypto site (neon, glow, casino gradients), a traditional bank (bureaucratic navy and grey), a generic SaaS template (identical rounded cards, illustrations, purple gradients), or a cluttered home broker (banners, pop-ups and offers fighting the data).

**Key Characteristics:**
- Dark, flat, tonal layering; borders instead of shadows.
- One family (Inter) with tabular figures everywhere numbers appear.
- Small, dense type scale (11-13px body range); size is reserved for the price and the page title.
- Color carries meaning, not decoration.
- Every quote shows its source and freshness.

## Colors

A near-black, blue-tinted neutral ramp with three semantic signals and three market hues.

### Primary
- **Signal Blue** (#4c8dff): the one actionable color. Primary buttons, active nav marker, focus rings, active tab underline, hover glow. Tint at 12% (`rgba(76,141,255,.12)`) for selection and soft fills.

### Semantic
- **Gain Green** (#1fbf75): positive change, "ao vivo" status. Pair with its 12% tint for change pills.
- **Loss Red** (#ef4552): negative change. Pair with its 12% tint for change pills.
- **Warn** (#e9b949): delayed-data and caution states.

### Market hues
- **B3 Gold** (#e9b949), **US Blue** (#6ea8fe), **Crypto Violet** (#b394f7): identify the market of a row, chart line or flag. Used as small marks (dots, flags, legend swatches), never as fills or text blocks.

### Neutral
- **Ground** (#0b0e13): page background and input wells.
- **Panel** (#141922) and **Panel Raised** (#181e28): the two surface layers; raised marks selected, active or hovered items.
- **Hover** (#1c2330): button hover.
- **Border** (#222a37) and **Border Soft** (#1a212c): soft separates panels and rows; border outlines controls.
- **Text** (#e7eaf0), **Text Secondary** (#a0a8b6), **Text Muted** (#7d8697): three steps of emphasis.

### Named Rules
**The Meaning-Only Rule.** Green and red mean gain and loss and nothing else; blue means "you can act here". If a color is not signalling a state, a market or an action, it should be a neutral.

**The Market Mark Rule.** Market hues appear as small marks next to the data, never as the background of a panel or the color of body text.

## Typography

**Font:** Inter (Google Fonts, 400/500/600/700), falling back to system-ui. One family for everything; hierarchy comes from size, weight and the three text greys. `font-feature-settings: 'tnum' 1, 'cv11' 1` on the body so every column of figures aligns.

### Hierarchy
- **Page Title** (600, 20px, -0.015em; 18px under 720px): one per page.
- **Price** (600, 16px on market cards; 22px on the asset header): the largest thing in a card.
- **Panel Title** (600, 13px, -0.005em): heading of each panel.
- **Body** (400, 13px, 1.45): default text and table cells.
- **Control** (500, 12.5px): buttons, inputs, segmented controls.
- **Label** (500, 11px, uppercase, 0.04em): table headers, sub-chart labels, panel footers.
- **Tag** (600, 10.5px, 0.02em): source and status badges.

## Layout

- App shell: fixed sidebar (232px; collapses to 64px icon rail, and off-canvas at phone widths) plus a 52px top bar.
- Content: padded 18px 20px 40px, max width 1680px, centered.
- Grid: panels in `.grid`/`.stack` with a 12px gap; two- and three-column grids (`.g-2`, `.g-3`) drop to one column on narrow screens.
- Market cards sit in one horizontal row per market group, scrolling sideways when space runs out; container queries hide the sparkline on narrow cards.
- Table rows are 36px; panel headers at least 44px.
- Breakpoints observed: 1280, 1100/1080, 760/720px.

## Elevation & Depth

Flat by design. Depth comes from tone (ground, panel, panel raised) and 1px borders, never from resting shadows.

**Shadow Vocabulary**
- `inset 2px 0 0 var(--accent)` / `inset 3px 0 0 var(--accent)`: active marker on nav items and selected rows.
- `inset 0 -2px 0 var(--accent)`: active tab underline.
- `0 0 0 3px rgba(76,141,255,.25)`: input focus ring.
- `--hover-shadow` (dark drop plus a faint blue ring and glow): only on a hovered interactive card.
- `0 0 40px rgba(0,0,0,.6)`: the off-canvas sidebar on mobile.

**The Tonal Stack Rule.** A surface is lifted by moving one step up the neutral ramp and gaining a border, not by adding a shadow. Shadows exist only as state indicators (active, focus, hover).

## Shapes

Gently rounded, small radii that stay out of the way: 4px for tags and flashes, 5px for chips and segment buttons, 6px for buttons, inputs and nav items, 8px for panels and cards, 10px for larger callouts. Circles only for dots and avatars; full pills only for small status capsules. Borders are always 1px.

## Components

### Buttons
Quiet, compact controls. 30px tall, 6px radius, 12.5px/500. Default: panel-raised fill with a border; hover moves to the hover tone. **Primary**: signal blue fill, white text, lighter blue on hover; one per view. **Ghost**: no fill or border, secondary text, panel-raised fill on hover. Focus: 2px blue outline offset 2px.

### Segmented control
Period and market switches. A ground-colored well (7px radius, 2px padding) holding 5px-radius buttons in secondary text; the active segment gets panel-raised fill and a 1px border ring.

### Chips
Toggleable filters. 24px tall, 5px radius, transparent with border; `.on` gets panel-raised fill and text color. May carry a 8x2px color line as a series legend.

### Inputs
30px, 6px radius, ground fill, 1px border; focus turns the border blue with a 3px soft blue ring.

### Panels
The basic container: panel fill, soft border, 8px radius. Header (44px min, 11px 14px padding, soft bottom border, 13px/600 title), body, and an optional footer in 11px muted text for sources and notes.

### Market card (signature)
Compact quote tile: label with source tag, price at 16px/600, change in green or red, sparkline on the right (hidden on narrow cards; rate cards show the last rate move instead). Hover raises it one tone and strengthens the border. Prices flash briefly when they change.

### Tables
Sticky uppercase 11px muted headers, right-aligned figures with tabular numerals, 36px rows, soft row borders; hovered rows get a blue-tinted gradient wash; the selected row gets an inset blue marker.

### Navigation
Sidebar items 32px, 6px radius, secondary text; hover uses panel fill; active uses panel-raised fill, text color and a 2px inset blue marker on the left.

### Tags and source dots
18px badges (4px radius, 10.5px/600) for data source and status; a colored dot variant marks live (green), delayed (warn) and demo data.

### Cartões XP deck
The one expressive surface: a fanned 3D card deck with swipe, flip and arrival spin, using `cubic-bezier(0.2, 0, 0, 1)`. It is the exception to the quiet motion rule and keeps its motion even under reduced-motion settings except for pointer tilt.

## Do's and Don'ts

### Do:
- **Do** set every figure in tabular numerals and right-align numeric columns.
- **Do** show the data source tag or dot (ao vivo, com atraso, demonstração) next to every quote.
- **Do** separate surfaces with the neutral ramp (#0b0e13, #141922, #181e28) and 1px borders.
- **Do** keep body copy at 13px and controls at 12.5px; reserve larger sizes for prices and page titles.
- **Do** use Signal Blue (#4c8dff) only for actions, focus and the active state.
- **Do** keep each market's hue (#e9b949, #6ea8fe, #b394f7) as a small mark beside its data.

### Don't:
- **Don't** use neon, glow-heavy effects or casino-style gradients (flashy crypto site).
- **Don't** use bureaucratic navy-and-grey corporate styling (traditional bank).
- **Don't** use identical rounded marketing cards, illustrations or purple gradients (generic SaaS template).
- **Don't** add banners, pop-ups or promotional blocks that compete with the data (cluttered home broker).
- **Don't** use green or red for anything other than gain and loss.
- **Don't** add resting drop shadows to panels or cards.
- **Don't** add a second typeface.
