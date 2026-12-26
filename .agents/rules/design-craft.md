# Design Craft, Mobile Ergonomics & Copy Discretion

## 1. Unboxed Visual Hierarchy (Anti-Card Fatigue)
- Use at most ONE focal elevated surface per workspace (e.g., the Next Appointment spotlight).
- Render secondary lists, metrics, receipts, and message threads as unboxed `divide-y` hairline rows with clean typography and generous breathing room.
- In horizontal ledger/booking rows, size media thumbnails to fill the row's left edge (`w-20 sm:w-24 self-stretch rounded-2xl object-cover`), never tiny floating squares.
- Strictly zero emojis, zero `<Sparkles />` icons, zero pulsing dots next to headings, and 100% circular (`rounded-full aspect-square`) profile avatars and rings.

## 2. Mobile-First Ergonomics & Google/Apple Tactile Feel
- Design for 360px phones first: zero horizontal scroll (`overflow-x-clip`, `min-w-0`), 44px minimum touch targets, and no collision between sticky workspace bars and the global bottom navbar. Always add `break-words [overflow-wrap:anywhere]` to user-authored titles and descriptions so unbroken strings never stretch mobile layouts.
- **Phone cardless feed, PC cards**: On public browsing feeds (`/services`), render edge-to-edge cardless Instagram-style posts on phones (`< 640px`) and elevate cleanly into crisp `rounded-3xl` cards on tablet/desktop (`>= 640px`).
- Action buttons follow Google's clean pill style (`rounded-full`) with generous natural padding (`px-5`/`px-6 py-2.5`), Title Case labels, crisp fill-vs-ghost hierarchy, `active:scale-95` compression, and optional `navigator.vibrate()` haptic feedback. Never stretch action buttons into unnecessarily wide rectangular bars when a compact natural-width `rounded-full` button fits cleanly.
- **Snackbar-only error feedback (no top-of-form error boxes)**: Surface every validation, auth, rate-limit, and API error via `useSnackbar()` (`showSnackbar(msg, 'error')` at `z-[9999]`) so users immediately see why a button did not proceed without scrolling up. Never place red error alert banners at the top of a form above inputs.
- **No autofillable text honeypots**: Never put hidden `<input type="text">` honeypots (such as `company_website`) inside user forms — browser autofill silently populates them and locks out real users. Enforce bot/spam protection via server-side rate limits and disposable-email filtering instead.
- **Clean input flow & Google-pill toggles**: On stepped forms, place any role toggle cleanly **above** the question heading using Google-style `rounded-full` elevated white/charcoal pills (never loud neon blocks) with domain-accurate icons (e.g. `Scissors` for Beauty Agent, never `Briefcase`). Place the primary text input **directly under** the heading and `Continue with Google` below the primary input/CTA.
- **Cached media loader safety**: Whenever hiding an `<img>` behind a spinner until `onLoad`, always inspect `imgRef.current.complete && imgRef.current.naturalWidth > 0` on mount/URL change and fall back to the raw source URL on error so browser-cached images (e.g. Recently Viewed) never spin forever.
- Use Framer Motion `layoutId` shared-element morphs for active tabs, sub-tabs, and detail sheets, plus swipe-down-to-dismiss (`drag="y"`) on mobile sheets (respecting `prefers-reduced-motion`).
- Every destructive/dangerous action uses a custom rounded confirmation modal (`"Are you sure you want to <action>?"`) with `Go Back` on the left and a colored `Yes` button on the right.

## 3. Messaging UX (WhatsApp Standard)
- Chat views must be responsive (`100dvh` full-screen on mobile, sleek side panel on desktop) with a back button, circular avatar, centered day-divider pills (`Today`, `Yesterday`), bubble-embedded timestamps with single/double read ticks, and a floating pill composer.

## 4. 100% Humanized Copy & Discreet Product Rules
- **Natural human voice (never creepy or pushy)**: Keep copy calm and plain. Do not repeat the user's first name in every heading, write fake flattery (`"Looking sharp"`), invent conversion stats (`"3× more inquiries"`), or use guilt/loss framing (`"so nothing you built is lost"`). Prefer everyday labels like `Address` over stiff labels like `Location`.
- **Zero AI-cliché placeholders**: Never use stereotypical placeholder names, brands, or emails (`"Amaka Okafor"`, `"Chinelo Adebayo"`, `"Kola Cuts"`, `"yourname@gmail.com"`, `"08012345678"`). Use clean functional prompts (`"First and last name"`, `"Your business or brand name"`, `"Street, estate, or area"`, `"Enter your email"`, `"Enter 11-digit number"`).
- **Never presume a user's trade or verification status**: Safe defaults (like launch city `Lagos`) are fine when clearly explained, but never pre-select a service category (like `Hair Styling & Braids`) on a live profile preview or draft a `"Verified..."` bio before the user chooses their trade and passes verification.
- **Human Relative Dates & Times**: Never display raw ISO dates (`2026-12-03`) or 24-hour seconds (`11:00:00`). Always format relative to today (`Today at 11:00 AM`, `Tomorrow`, `Yesterday`, `Dec 3 · 11:00 AM`).
- **Zero Developer Jargon**: Never leak technical terms (`Supabase`, `RPC`, `NUBAN`, `database`, raw stack/error strings) in snackbars, buttons, or empty states.
- **No Exposed Internal Rules**: Never display internal system/moderation/storage concepts (`"Permanent Platform Record"`, `"booking evidence"`, `"stored permanently"`, `"Recorded"`, `"Chat Record"`) to users.
- **Strict Phone Privacy**: Never display Beauty Agent phone numbers, `tel:` links, or `wa.me` direct-contact buttons anywhere in the customer-facing UI, and never display banners or pills explaining that phone numbers are hidden. In-app chat is the sole communication channel.
