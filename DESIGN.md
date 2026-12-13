---
version: alpha
name: ClearNote 轻译
description: Calm, eye-friendly visual language for ClearNote, a zero-configuration Chrome extension for workplace English-Chinese translation and bilingual grammar explanations.
colors:
  bg-page: "#f6f7f5"
  bg-card: "#ffffff"
  bg-subtle: "#eff2ef"
  border-light: "#e4e8e5"
  border-focus: "#177961"
  text-main: "#18221f"
  text-secondary: "#4c5955"
  text-muted: "#76847f"
  brand: "#177961"
  brand-hover: "#12614e"
  brand-soft: "#e7f4f0"
  amber-soft: "#fef5e6"
  amber-border: "#fde2b4"
  amber-text: "#92400e"
typography:
  sans:
    fontFamily: '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", system-ui, sans-serif'
    fontSize: 14.5px
    lineHeight: "1.65"
rounded:
  md: 10px
  lg: 14px
---

## Overview

ClearNote (轻译) is a zero-configuration Chrome extension built for non-native professionals who read and write English at work. Its visual system pairs a calm, eye-friendly sage-tinted neutral canvas with deep forest-emerald accents and generous reading typography so translations, grammar checks, and bilingual explanations stay clear during extended workday use without obstructing underlying content.

## Colors

- **Surface hierarchy**: Use `bg-page` as the default page and workspace canvas, `bg-card` for primary content containers and floating panels, and `bg-subtle` for recessed control tracks, secondary pill groups, and subtle hover fills. Frame containers with hairline `border-light` strokes rather than heavy dividers.
- **Text hierarchy**: Set primary copy, headings, and translated output in `text-main`; use `text-secondary` for supporting descriptions, inactive controls, and dictionary definitions; reserve `text-muted` for metadata, placeholders, and low-priority actions.
- **Brand accent**: Reserve `brand` for primary action buttons, active mode indicators, focus borders (`border-focus`), checkbox accents, and step markers. Transition primary fills to `brand-hover` on hover, and use `brand-soft` paired with `brand` text for status pills, selected chips, and language direction badges.
- **Category & semantic feedback**: Use `amber-soft`, `amber-border`, and `amber-text` for grammar issue category tags. For inline grammar diffs, pair a soft rose-red pill with dark crimson strikethrough text for removed phrasing and a soft mint-emerald pill with deep forest-green semibold text for corrected phrasing. Place full corrected sentences and zero-error confirmation banners on a light mint-tinted surface with a soft emerald border.

## Typography

- **System CJK-first stack**: Apply `typography.sans` globally with antialiased font smoothing so Simplified Chinese explanations and English workplace drafts render crisply with zero webfont latency.
- **Reading comfort**: Maintain generous line-height on body copy and expand both font size and line-height for primary reading surfaces (translated output, corrected English text, and grammar explanations) to prevent eye strain across long messages.
- **Weight and tracking**: Use bold weights with slightly tightened negative letter-spacing for page and brand titles; use semibold weights for buttons, tabs, badges, and section labels so interactive affordances stand out without relying on heavy color saturation.

## Layout

- **Full-page surfaces**: Center marketing, documentation, and onboarding layouts in a single readable column on `bg-page` with generous vertical breathing room between the hero header, stacked feature or step cards, and bottom call-to-action.
- **Utility workspaces**: Organize narrow companion views (popup and side panel) as full-height vertical flex columns with a sticky `bg-card` header, a two-column mode switcher, a compact context bar, and a scrollable card stack.
- **Action bars**: Arrange control bars with space-between alignment and wrap-friendly flex gaps so bilingual labels and secondary actions adapt cleanly across side-panel and desktop widths.

## Elevation & Depth

- **Flat-first layering**: Establish depth primarily through `bg-page` to `bg-card` tonal contrast and `border-light` strokes. Keep default card shadows minimal and cool-slate tinted so stacked cards never feel heavy.
- **Interactive lift**: Apply a subtle shadow to active segmented-control pills and active mode tabs to separate the selected state from its recessed `bg-subtle` track.
- **Floating overlays**: Reserve multi-layered drop shadows for elements detached from the page flow—brand hero icons, Shadow DOM selection pills, floating translation cards, and bottom-sheet drawers.

## Shapes

- **Container radii**: Apply `rounded.lg` to primary cards, input surfaces, and structured callout blocks, scaling slightly larger only for full-page feature cards or bottom-sheet top corners.
- **Control radii**: Apply `rounded.md` (or slightly tighter radii for compact toolbar buttons) to buttons, text inputs, choice chips, and nested issue items.
- **Pill geometry**: Use full pill rounding for status badges, explanation-language toggles, clipboard toggles, and step number circles; use compact rounded rectangles for inline grammar diff highlights and category tags.

## Components

- **Buttons**:
  - *Primary*: Solid `brand` fill, white semibold label, `brand-hover` on hover; use for the single main action per card or hero section.
  - *Secondary*: `bg-card` fill with a crisp neutral border and `text-main` semibold label, shifting to `bg-subtle` on hover.
  - *Ghost*: `bg-card` fill with `border-light` border and `text-secondary` label for header tools and utility actions.
  - *Text*: Borderless `text-muted` button that gains `bg-subtle` fill and `text-main` text on hover for reset, close, or secondary utility actions.
- **Segmented controls & mode tabs**: Nest borderless buttons inside a recessed `bg-subtle` container; elevate the active option with `bg-card` background, `brand` text, and a light shadow. Use pill tracks for binary toggles (such as Chinese/English explanation language) and rounded rectangular tracks for multi-option mode switchers.
- **Input & demo cards**: Wrap editable textareas inside a `bg-card` container that transitions to `border-focus` with a soft emerald ring on `focus-within`. Place mode selectors, status hints, and submit buttons inside a top-bordered footer row. For static example quotes on onboarding or landing pages, use a slightly tinted neutral inset box with a compact metadata header above the sample text.
- **Grammar diff & issue cards**: Display the corrected sentence in a mint-tinted card with inline emerald highlight pills marking each change. Below it, render each explanation in a `bg-card` issue card containing a wrapping change row (amber category tag, crimson strikethrough original span, arrow, emerald corrected span) above a soft recessed explanation block.
- **Restrained overlays**: Keep inline webpage selection triggers as compact two-action floating pills (primary `brand` action + subtle secondary action) that reveal the floating result card only on click, animating in with a brief subtle upward fade.

## Do's and Don'ts

### Do

- Keep surfaces calm and low-glare by anchoring layouts on `bg-page` and `bg-card` with `brand` reserved for focal actions and active states.
- Present grammar feedback with paired before/after inline diff pills and plain-language bilingual explanations so users understand why a phrasing changed.
- Keep onboarding and landing demonstrations zero-friction so visitors can immediately understand the read-and-write workflow without configuration steps.

### Don't

- Don't auto-expand large floating cards or modals on passive text selection or single copy; keep triggers restrained until the user explicitly invokes them.
- Don't gate core translation or grammar functionality behind account registration walls or API-key setup forms.
- Don't style secondary feedback or upgrade banners with competing `brand` fills; keep them visually subordinate so they never interrupt the core reading and writing flow.
