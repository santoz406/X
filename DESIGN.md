# DESIGN.md — X Panel Design System

Derived directly from official `shadcn.io` Raycast & Linear `DESIGN.md` specifications (`https://www.shadcn.io/design/raycast/raw`, `https://www.shadcn.io/design/linear/raw`) and built on official **shadcn/ui** (`new-york` style, Radix UI primitives, Tailwind CSS variables).

## Rules
- **Zero branding**: No logo, no app name, no decorative title letters inside the panel.
- **Zero AI-slop**: No drop shadows on cards, no neon glows, no purple gradients, no glass blur blobs.
- **Hierarchy via surface ladder + hairline borders**: Every panel tier lifts by a small luminance step separated by `1px solid var(--border)`.
- **Strict sentence case**: Use sentence case across headings, tabs, buttons, and labels (only true acronyms like `LUFS`, `BPM`, `MCP`, `SRT`, `LUT`, `PiP`, `SFX` remain uppercase).

## Color Tokens (Premiere Dark / Raycast Ladder)
- `--background`: `#141416` (`240 5% 8.5%`) — base canvas docked in Premiere Pro
- `--popover`: `#18181b` (`240 5% 10%`) — floating Radix selects & tooltips
- `--card`: `#1a1a1e` (`240 5% 11%`) — tool tiles & inspector cards
- `--secondary` / `--muted`: `#232327` (`240 5% 14.5%`) — subtle wells & tabs track
- `--accent`: `#2a2a30` (`240 5% 17.5%`) — row hover
- `--input`: `#121214` (`240 6% 7.5%`) — inset fields & canvas wells
- `--border`: `#29292e` (`240 5% 17%`) — hairline dividers
- `--primary`: `#fafafa` (`0 0% 98%`) with `--primary-foreground`: `#0f0f11` (`240 6% 6%`) — Raycast pure white primary action button
- `--foreground`: `#f4f4f6` (`240 5% 96%`)
- `--muted-foreground`: `#9c9c9d` (`240 3% 62%`)
- Semantic status (functional only):
  - `--status-ok`: `#59d499` (live connection dot)
  - `--status-active`: `#57c1ff` (waveform threshold line & active slider accent)
  - `--status-danger`: `#ff6161` (silence cut overlays & error states)

## Typography
- **Font**: Bundled offline `Inter` (`@fontsource/inter`, weights `400`, `500`, `600`).
- **OpenType features**: `font-feature-settings: "calt", "kern", "liga", "ss03";` (Raycast signature alternate single-story `g`).
- **Numeric precision**: `font-variant-numeric: tabular-nums;` on all timecodes, dB, LUFS, BPM, and percentages.
- **Icons**: `lucide-react`, uniform `strokeWidth={1.6}`, `size-3.5` (controls) or `size-4` (tiles/header).

## Radius Ladder
- `4px` — `<kbd>` keycaps & micro bars
- `6px` (`--radius: 0.375rem`) — buttons, inputs, select triggers, command rows
- `8px` — cards & popover containers
