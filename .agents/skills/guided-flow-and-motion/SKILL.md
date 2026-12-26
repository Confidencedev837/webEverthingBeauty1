---
name: guided-flow-and-motion
description: >-
  Use this skill when building or refactoring multi-step forms, modals, bottom sheets,
  dashboards, category pickers, or interactive flows in Everything Beauty so they share
  one component, feel tactile with iOS-spring morph animations, and respect the brand's
  clean unboxed hierarchy.
---

# Guided Flow, Motion & Clean Hierarchy

Follow these steps whenever creating or redesigning an interactive user flow, modal, or dashboard surface.

## 1. Single Source of Truth (Never Duplicate Flows)
- Never maintain two separate components for the same task (e.g., a quick-create modal and a full-page wizard).
- Build **one** shared flow component (reference: `components/agent/ServiceCreatorFlow.tsx`) that accepts `mode?: 'modal' | 'page'`.
- Wrap it lightly in:
  - A responsive sheet wrapper (`CreateServiceModal.tsx`) for in-place overlays (locks body scroll, handles Escape/backdrop via `closeRequestTick` so unsaved-work guards always run).
  - A thin route wrapper (`pages/CreateService.tsx`) for direct URLs.

## 2. Step-by-Step Momentum & 30% Endowed Progress
- Replace long scrolling forms with 3–5 bite-sized steps.
- Show a **clearly readable progress bar** (`h-2.5` rounded trough + rounded spring fill, never a thin `3.5px` hairline) paired with `Step X of Y` and percentage, **starting at 30%** on Step 1 so users immediately feel momentum.
- Smoothly shift both the bar fill and percentage color across stages as progress climbs: royal violet (`#6C35A6`, `< 55%`) -> warm amber (`#F59E0B`, `55%–84%`) -> warm emerald (`#10B981`, `85%–100%`), advancing live during form submission.
- Scroll the step body back to the top when moving between steps, and persist text drafts to `sessionStorage` or `localStorage` where helpful.

## 3. Tactile iOS-Spring Motion & Spatial Continuity
- **Mobile bottom sheets & modals**: Use `<OriginMorphModal>` (`components/motion/OriginMorphModal.tsx`) so modals/sheets stretch cleanly from the tapped control using GPU-composited `transform + opacity` only (`stiffness: 360, damping: 32, mass: 0.82`). Mobile sheets use `rounded-t-[2rem]` + subtle top grabber bar.
- **Full-page hero morphs (never desktop popups)**: Never convert a full destination page (such as `ServiceDetail`) into a floating desktop popup modal, and NEVER wrap the whole app in a global `<LayoutGroup>` or apply `layoutId` to heavy multi-hundred-node card containers (causes severe lag). Scope `layoutId` only to small isolated controls (tabs, pills, selection checks) and use single-element GPU Web Animations FLIP (`components/motion/iosMorph.ts`) for card-to-page hero morphs.
- **Step transitions**: Use `AnimatePresence mode="wait"` with directional horizontal slides (`enter` / `exit` driven by `direction: 1 | -1`).
- **Press feedback**: `whileTap={{ scale: 0.95–0.97 }}`, optional feature-detected `navigator.vibrate(10)` haptics (`triggerHaptic`), and respect `prefers-reduced-motion`.
- **Always place conditionals inside `<AnimatePresence>`** (never `if (!isOpen) return null` before it) so exit animations actually run.
- **Feedback layer discipline**: Always surface validation, auth, and rate-limit errors via `useSnackbar()` (`z-[9999]`, floating fixed in viewport) so users never have to scroll up to see why a button did not proceed. Reserve small on-row status notes strictly for live upload thumbnails/states inside a file-picker row, never top-of-form red error banners.
- **Animated dropdowns over mystery sliders**: When choices have scope context (such as launch cities `Lagos` and `Ibadan`), use a spring-animated dropdown (`ChevronDown` rotate, outside-click & Escape dismiss, wrapped in `overflow-x-clip` rather than `overflow-hidden` so menus never clip) with a plain 1-line explanation of why those options exist.
- **GPS-assisted editable `Address` input**: Offer a 1-tap `Use Current Address` action (browser Geolocation + OpenStreetMap Nominatim reverse-geocode + `detectLaunchCityFromCoords`) that writes straight into an editable `Address` field so users can read and edit it freely.

## 4. Visual Hierarchy & Anti-Clutter Rules
- **No cramped tinted pills**: Never wrap filter tabs, categories, stats, prices, or media overlays inside tight low-padding rounded chips/pills (`px-2 py-0.5 rounded-md/xl` tinted badges). Use clean unboxed typographic hierarchy (bold active vs quiet muted inactive + animated `2px` underline for filters/tabs, and pill-free scrim typography + bare white drop-shadowed glyphs on media).
- **Tall portrait media grids (`aspect-[3/4]`)**: Profile media grids (Services, Reels, Liked) must use modern tall portrait `aspect-[3/4]` (and `aspect-[9/16]` on mobile Reels) with crisp `2px` mobile dividers — never boxy `1:1` (`aspect-square`) tiles. Keep phone profile avatars generous (`90px+`) with only a delicate hairline ring.
- **No card-in-card nesting**: Separate sections with crisp hairlines (`border-b` / `divide-y`) and whitespace rather than stacking bordered boxes.
- **No dead voids**: Balance odd counts cleanly (e.g., for 5 category tiles, use a `2 + 2 + 1` grid with the 5th spanning `col-span-2`).
- **Max 2 action buttons per row**: Keep primary action leading + 1 secondary (`Go Back` + `Continue` / `Publish Service`). Place any 3rd or destructive action on a quiet separate row below.
- **Typography**: Zero `uppercase` classes on headings, labels, or eyebrows; zero `font-light` on visible copy. Pair natural sentence-case headlines with upright `font-editorial` accents (never forced italic) and use Title Case on buttons.
- **Friendly inline guidance**: Use card-free left-accent notes (`border-l-2 border-amber-400 pl-3.5 py-0.5` with a crisp `Lightbulb` icon) to encourage best practices (e.g., clear upfront pricing, hashtag discovery, one look per service).
- **In-place insights**: On mobile analytics/insights views, expand details directly underneath the tapped item with photo-first rows and warm-green progress bars so users never have to scroll manually to find what changed.

## 5. Verification Checklist
1. Inspect layout at `360px` (mobile) and `1280px` (desktop) in both light and dark mode.
2. Confirm zero emojis, zero `<Sparkles />`, zero `uppercase` labels/eyebrows, zero `font-light`, and at most 2 buttons per horizontal row.
3. Run `npx tsc --noEmit --pretty false` and `npm run build` and confirm exit code `0`.
