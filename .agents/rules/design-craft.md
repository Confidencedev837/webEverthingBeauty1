# Design Craft, Mobile Ergonomics & Copy Discretion

## 1. Unboxed Visual Hierarchy (Anti-Card Fatigue)
- Use at most ONE focal elevated surface per workspace (e.g., the Next Appointment spotlight).
- Render secondary lists, metrics, receipts, and message threads as unboxed `divide-y` hairline rows with clean typography and generous breathing room.
- In horizontal ledger/booking rows, size media thumbnails to fill the row's left edge (`w-20 sm:w-24 self-stretch rounded-2xl object-cover`), never tiny floating squares.
- Strictly zero emojis, zero `<Sparkles />` icons, zero pulsing dots next to headings, and 100% circular (`rounded-full aspect-square`) profile avatars and rings.

## 2. Mobile-First Ergonomics & Google/Apple Tactile Feel
- Design for 360px phones first: zero horizontal scroll, 44px minimum touch targets, and no collision between sticky workspace bars and the global bottom navbar.
- Action buttons follow Google's clean pill style (`rounded-full`), Title Case labels, crisp fill-vs-ghost hierarchy, `active:scale-95` compression, and optional `navigator.vibrate()` haptic feedback.
- Use Framer Motion `layoutId` shared-element morphs for active tabs, sub-tabs, and detail sheets, plus swipe-down-to-dismiss (`drag="y"`) on mobile sheets (respecting `prefers-reduced-motion`).
- Every destructive/dangerous action uses a custom rounded confirmation modal (`"Are you sure you want to <action>?"`) with `Go Back` on the left and a colored `Yes` button on the right.

## 3. Messaging UX (WhatsApp Standard)
- Chat views must be responsive (`100dvh` full-screen on mobile, sleek side panel on desktop) with a back button, circular avatar, centered day-divider pills (`Today`, `Yesterday`), bubble-embedded timestamps with single/double read ticks, and a floating pill composer.

## 4. 100% Humanized Copy & Discreet Product Rules
- **Human Relative Dates & Times**: Never display raw ISO dates (`2026-12-03`) or 24-hour seconds (`11:00:00`). Always format relative to today (`Today at 11:00 AM`, `Tomorrow`, `Yesterday`, `Dec 3 · 11:00 AM`).
- **Zero Developer Jargon**: Never leak technical terms (`Supabase`, `RPC`, `NUBAN`, `database`, raw stack/error strings) in snackbars, buttons, or empty states.
- **No Exposed Internal Rules**: Never display internal system/moderation/storage concepts (`"Permanent Platform Record"`, `"booking evidence"`, `"stored permanently"`, `"Recorded"`, `"Chat Record"`) to users.
- **Strict Phone Privacy**: Never display specialist phone numbers, `tel:` links, or `wa.me` direct-contact buttons anywhere in the customer-facing UI, and never display banners or pills explaining that phone numbers are hidden. In-app chat is the sole communication channel.
