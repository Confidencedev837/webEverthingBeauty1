# Everything Beauty — Complete Agent Guide, System Prompt & Brand Taste

> **Canonical Rulebook (Start Here)**: This file combines your **Complete Global System Prompt** (also available standalone at [GLOBAL_SYSTEM_PROMPT.md](./GLOBAL_SYSTEM_PROMPT.md) so you can copy it into `~/.gemini/GEMINI.md` on any machine for all projects), your **Everything Beauty Design Taste & Product Rules**, and the **Technical Architecture Reference**.
> See also [AGENTS.md](./AGENTS.md) for a quick architectural cheat sheet.

---

## Quick Navigation

| Section | What You Will Find Here |
| :--- | :--- |
| [0. Non-Negotiables At A Glance](#0-non-negotiables-at-a-glance) | Hard rules that apply on every task without exception |
| [Part A: Complete Global System Prompt & Engineering Directive](#part-a-complete-global-system-prompt--engineering-directive) | Verbatim all-project directive (`~/.gemini/GEMINI.md`): persona, TypeScript rigor, security defaults, UI craft, state management |
| [Part B: Everything Beauty Design Taste & Product Rules](#part-b-everything-beauty-design-taste--product-rules) | Launch regions, typography, colors, micro-interactions, email taste, UX safeguards |
| [Part C: Technical Architecture & Codebase Map](#part-c-technical-architecture--codebase-map) | Stack, file structure, routing, auth, Supabase data layer, edge functions |

---

## 0. Non-Negotiables At A Glance

1. **Zero Emojis Anywhere**: Never place emojis in UI copy, buttons, placeholders, toasts, emails, console logs, code comments, documentation, or Git commit messages. Use `lucide-react` SVG icons only.
2. **Never Use `Sparkles`**: `<Sparkles />` and 4-pointed AI-star motifs are strictly forbidden across the entire app. Everything Beauty is a refined human-to-human luxury marketplace, never an AI novelty template.
3. **Circular Avatars & Custom Dangerous-Action Modals**:
   - **Never** use squircles (`rounded-xl` / `rounded-2xl`) for profile pictures or avatar rings — always use `rounded-full aspect-square`.
   - **Always** guard dangerous/destructive actions (cancelling bookings, signing out, deleting services/items) with a custom rounded confirmation popup asking `"Are you sure you want to <action>?"` with **`Go Back`** on the **left** and a colored rounded **`Yes` / `Yes, <Action>`** button on the **right** (never browser `window.confirm()`).
4. **Typography Taste**:
   - **Never** use unnecessary `uppercase` / all-caps on headlines, subheadings, or eyebrow labels. Use natural sentence case or lowercase paired with upright `font-editorial` (`Playfair Display`, **never italic**) or `font-display-tall` (`Cormorant Garamond` upright).
   - **Never** place pulsing dots or decorative dots next to headings or eyebrow labels.
   - **Always** use **Title Case** on buttons and primary CTAs (e.g., `Explore Services`, `Book Now`, `Browse Verified Specialists`).
   - **Never** use `font-light` for user-visible content.
4. **Launch Geography & Market**: Nigeria (NGN currency, `₦`). Launch cities/states are strictly limited to **South-West Nigeria (Lagos, Oyo, Ogun, Osun, Ondo, Ekiti) + FCT Abuja + Rivers (Port Harcourt)**. Do not open all 36 states unless explicitly instructed.
5. **Booking & Contact Rules**:
   - Phone numbers must be validated as **11 Nigerian digits starting with `0`** (e.g., `08012345678`) with the verification notice telling customers to ensure accuracy.
   - Required fields must be explicitly marked (`*`).
   - Validation errors surface cleanly in a **non-clipped Snackbar** (responsive full-width on mobile, persistent until fixed/dismissed).
   - Specialist privacy gate: never expose exact customer street address, GPS link, or phone number on the agent side until booking status is `CONFIRMED` or `COMPLETED`.
6. **Completeness & Verification**: No `// TODO` placeholders, no `any` leaks, no silent `catch {}`, no new packages without approval. Always run `npx tsc --noEmit` and `npm run build` after changes, deploy if requested, and **always explain clearly what was done** with only directly verified outputs.
7. **Max Two Buttons Per Row**: Never place 3 or more action buttons together on the same horizontal row (especially on mobile booking/service rows like `[Chat] [Accept] [Decline]`). Keep at most 2 buttons on one row (primary action leading + 1 secondary action), and separate any 3rd or destructive action onto its own quiet row/link underneath so users never mis-tap or feel crowded.
8. **Unified Brand Terminology (`Beauty Agents` & `Customer`)**: Across the entire website, UI, modals, and emails, always call service providers **Beauty Agents** (never `Specialist`, `Beauty Professional`, `Beauty Expert`, or generic `Artists`). Call buyers **Customers** (never `Client`) in agent/admin/auth/email copy, and never stamp a `"Customer"` or `"Client"` role tag on a customer's own Navbar, Dashboard, or Account/Profile page — keep their own workspace completely natural.
9. **Strictly No Cramped Tinted Pills & Tall Portrait Media Grids**:
   - **Never use cramped tinted pills** (small rounded rectangles with tight padding where the fill is a muted tint of the text inside — e.g. `px-2 py-0.5 rounded-md bg-black/60` or tinted category filter chips / follower stat boxes). Express state and separation through **clean typographic hierarchy** (weight, color contrast, subtle tabular counts, animated `2px` underlines for filters/tabs) and **pill-free drop-shadowed text/icons over gentle scrims** on photography.
   - **Never use boxy `1:1` squares (`aspect-square`) for profile media grids**: use modern Instagram-style **tall portrait `aspect-[3/4]`** (or `aspect-[9/16]` for mobile reels) with razor-thin `2px` mobile dividers and large, crisp circular avatars (`90px+` on phone) with only a whisper-subtle hairline ring.
10. **Always Use Snackbar For Error & Action Feedback (Never Top-Of-Form Red Banners)**:
    - Always surface validation, auth, rate-limit, and network error feedback via `useSnackbar()` (`showSnackbar(msg, 'error')` at `z-[9999]`), so users immediately see why a button did not proceed without ever having to scroll back up the page.
    - Never bury errors solely inside a red box at the top of a form above the inputs (and never put browser-autofillable hidden text honeypots that falsely reject real users).

---

# Part A: Global System Prompt & Engineering Directive

The full all-project engineering directive (persona, strict TypeScript rigor, senior-engineer security/auth/payment/upload defaults, UI craft, accessibility, and verification discipline) lives in [GLOBAL_SYSTEM_PROMPT.md](./GLOBAL_SYSTEM_PROMPT.md) and is already active globally via `~/.gemini/GEMINI.md`. Read it directly whenever porting this workspace to a new machine; it is not duplicated verbatim here so this file stays well within Antigravity's 24 KB rule budget with zero truncation.

---

# Part B: Everything Beauty Design Taste & Product Rules

## B1. Brand Identity & Color Tokens

Never hardcode these hex values inline when a Tailwind token exists (`index.html` / `tailwind.config.ts`):

| Token | Value | Role |
| :--- | :--- | :--- |
| `brand-primary` | `#32104D` | Deep Plum — structural headings, primary dark typography, wordmark |
| `brand-interactive` | `#6C35A6` | Royal Violet — primary buttons, active tabs, key links |
| `brand-accent` | `#A78BCE` | Soft Lavender — auto-mapped `text-brand-interactive` in dark mode |
| `brand-surface` | `#F3EDF8` | Lavender Mist — light editorial surfaces, soft card fills |
| `brand-background` | `#FDFBFF` | Pearl White — elevated surfaces, forms, inputs |

**Dark Mode Palette**:
- Page background: `dark:bg-[#0D0D0D]`
- Primary cards: `dark:bg-[#161616]` or `dark:bg-[#1A1A1A]`
- Elevated surfaces: `dark:bg-[#202020]`
- Borders: `dark:border-[#262626]` or `dark:border-[#2D2D2D]`
- Body muted text: `dark:text-[#B0B0B0]` or `dark:text-[#A0A0A0]`
- Global rule in `index.html`: `text-brand-interactive` switches automatically to `#A78BCE` on dark surfaces.

---

## B2. Typography & Copy Taste

- **Primary UI Font**: `Plus Jakarta Sans` (`font-sans`, also mapped on Tailwind `font-serif`).
- **Editorial Accent Font**: `Playfair Display` (`font-editorial`) — **always upright**, paired inline for understated contrast inside sentence-case headings. Never force `italic` unless requested.
- **Monumental Display Font**: `Cormorant Garamond` (`font-display-tall`, weights `300/400/500`, upright) — used for refined architectural numerals and About hero display typography.
- **Sentence-Case Headlines & Labels**: Never style section headers, eyebrows, badges, or email titles in all-caps (`uppercase` + wide tracking) unless the user specifically asks for it.
- **Button Hierarchy**:
  - Buttons use **Title Case** (`Book Now`, `Explore Services`, `View Profile`, `Resume Booking`).
  - On service/specialist cards (`CustomerHome.tsx`, `Agents.tsx`), **`Book Now`** must visually lead (filled violet pill, `flex-1` dominant CTA) while secondary actions (`View Portfolio`, `View Profile`) stay quiet muted text/ghost links.

---

## B3. Visual Signatures & Editorial Motifs

Established visual patterns that define the brand's taste across pages:

1. **Stepped Pixel-Grid Corner Art (`About.tsx`, `FAQ.tsx`)**:
   - Crisp stepped pixel-grid corner cutouts paired with detached stepped tiles (`About.tsx` `HeroMosaicShowcase`), or twin-corner diagonal stepped ribbon accents + L-brackets (`FAQ.tsx` `FaqSteppedShowcase`) on architectural photography/illustrations.
   - 3D floating transparent assets (`public/images/about-calendar-icon.png`) anchored cleanly at corners with soft drop depth.
2. **Carousel Interaction (`components/ServiceCard.tsx`, `pages/ServiceDetail.tsx`)**:
   - Clean arrow-free media swiping (`touch-pan-y` drag/swipe + discrete indicator dots) — no cluttered `<ChevronLeft />` / `<ChevronRight />` overlay arrows blocking photography.
3. **Breadcrumbs & Back Navigation (`pages/AgentProfile.tsx`, `pages/ServiceDetail.tsx`)**:
   - Tactile 44px+ minimum pill controls (`All Specialists`, `Services`) for effortless thumb tapping on mobile.
4. **Compact Brand Loader (`components/LoadingState.tsx`)**:
   - Keep loading states compact (`min-h-[34vh]`, `36–40px` crest, `w-14/w-16` subtle halo, `w-2 h-2` status orbs) — never oversized full-screen blocking banners.
5. **Non-Clipped Persistent Snackbar (`components/Snackbar.tsx`)**:
   - Full-width safe-area positioning on small viewports (`left-4 right-4` on mobile, anchored bottom-right on `sm+`) with vertical spring animation (`y: 24 -> 0`) so messages never clip off horizontal screen edges.
   - Supports keyed deduplication (`key`) and `persistent: true` + `dismissSnackbar(key)` for validation gates.
   - **Like vs Favorite Notification Taste**: Service **Likes** update smoothly inline and trigger email alerts without throwing noisy bottom snackbars (`ServiceCard.tsx`, `ServiceDetail.tsx`, `AgentProfile.tsx`); **Save/Favorite** toggles keep snackbar confirmation.

---

## B4. Booking Flow, Launch Regions & Location Precision

### Launch Market Boundaries (`pages/Booking.tsx`)
Strictly scoped to **8 active Nigerian launch territories**:
- **South-West**: Lagos, Oyo, Ogun, Osun, Ondo, Ekiti
- **North-Central (only)**: FCT Abuja
- **South-South (only)**: Rivers (Port Harcourt)

No other states are active at launch. Out-of-scope regions must remain blocked with clear messaging rather than opening nationwide prematurely.

### Step 2 Location & Validation UX (`pages/Booking.tsx`)
1. **Two Clear Modes**:
   - **Use My Current Location**: High-accuracy browser geolocation validated through `isWithinNigeria()` geofence so desktop/VPN/ISP IP routing errors (such as South Africa IP fallbacks) are immediately rejected with clear recovery options, plus coarse accuracy warnings when `coords.accuracy > 800m` (indoors/Wi-Fi).
   - **Manual Search & Pin**: Photon + Nominatim search filtered to Nigeria launch zones, plus direct Google Maps pin fallback (`handlePinQueryOnGoogleMaps`) and manual street/landmark entry.
2. **Explicit Validation & Required Indicators**:
   - All required fields show clear asterisks (`<RequiredMark />`).
   - Phone input enforces **11 Nigerian digits starting with `0`** (`sanitizePhoneInput`, `isValidNgPhone11`) with explicit helper text stating the number will be verified.
   - Step validation errors trigger the persistent keyed `booking-error` Snackbar (never clipped off-screen, auto-dismissed once corrected) plus inline field indicators.
3. **Bento Booking Summary & Quick Preview**:
   - Two-column desktop bento layout pairing interactive booking controls with sticky service summary and an in-flow Service Quick Preview modal.
4. **Booking Draft Persistence (`services/navigationState.ts`)**:
   - Multi-step booking inputs (`date`, `time`, `address`, `phone`, `notes`, `locationMethod`, coordinates) automatically persist to `localStorage` (`eb_booking_draft_<serviceId>`) and track the active booking service (`eb_nav_active_booking_service_id`).
   - Returning via the **Services** nav item or **Resume Booking** CTA restores customers cleanly to where they left off.

---

## B5. Email Taste & Social Notification Rules (`supabase/functions/send-email/`)

- Warm neutral luxury editorial HTML (`renderLayout`, `renderDetailTable`) — clean hairline tables, generous whitespace, upright serif display headlines, zero `uppercase` eyebrows, zero monospace clutter, zero emojis.
- Supports transactional booking updates, reminders (`send-booking-reminders/`), and **`SOCIAL_SERVICE_LIKE`** alerts (with self-like skip + 24h anti-spam cooldown per customer/service).

---

# Part C: Technical Architecture & Codebase Map

## C1. Stack & Deployment

- **Frontend**: React 19 · TypeScript · Vite · Tailwind CSS (CDN + inline config in `index.html`) · Framer Motion (`^12`) · React Router v7 (`BrowserRouter`, clean paths) · Lucide React · Lenis (`SmoothScroll`)
- **Backend**: Supabase Auth + Postgres + Storage + Edge Functions (Deno)
- **Production Domain**: `https://www.everythingbeauty.app` (Vercel; also configured in `vercel.json`)
- **GitHub Repo**: `https://github.com/Confidencedev837/webEverthingBeauty1` (`main` branch)

---

## C2. Repository Structure

```text
/
├── GEMINI.md                     # Complete rulebook: Global System Prompt + Brand Taste + Architecture (this file)
├── GLOBAL_SYSTEM_PROMPT.md       # Standalone verbatim copy of user's all-project global prompt (~/.gemini/GEMINI.md)
├── AGENTS.md                     # Quick architecture reference & checklist
├── App.tsx                       # Root: HashRouter -> SmoothScroll -> AuthProvider -> SnackbarProvider -> Routes
├── index.html                    # Fonts (Plus Jakarta Sans, Playfair Display, Cormorant Garamond), Tailwind tokens, dark CSS
├── types.ts                      # Single source of truth for all TypeScript interfaces & enums
├── constants.ts                  # Shared app constants & Nigerian launch configs
│
├── pages/
│   ├── Home.tsx                  # Dispatches GuestHome / CustomerHome / AgentHome by role
│   ├── GuestHome.tsx             # Unauthenticated landing page
│   ├── CustomerHome.tsx          # Personalized customer home
│   ├── AgentHome.tsx             # Personalized agent home
│   ├── Auth.tsx                  # Email + Google auth with post-auth redirect preservation
│   ├── ResetPassword.tsx
│   ├── Services.tsx              # Catalog + active booking draft awareness
│   ├── ServiceDetail.tsx         # Service page, gallery swipe, Like email trigger, Resume Booking
│   ├── Booking.tsx               # Multi-step booking, launch-scoped location, 11-digit phone check, draft restore
│   ├── Agents.tsx                # Verified specialist directory, intelligent search, pagination (12/page)
│   ├── AgentProfile.tsx          # Specialist public portfolio & services
│   ├── CustomerDashboard.tsx     # Customer bookings, chat, reviews
│   ├── AgentDashboard.tsx        # Services, gallery, bookings, privacy gate & Get Directions dispatch
│   ├── AdminDashboard.tsx        # Verification queue, user directory, stats
│   ├── About.tsx                 # Editorial About page with stepped pixel mosaic hero
│   ├── FAQ.tsx                   # Stepped ribbon artwork hero & accordion
│   ├── Contact.tsx
│   ├── Legal.tsx
│   ├── CreateService.tsx
│   └── NotFound.tsx              # Guarded against Supabase OAuth callback URLs (isAuthCallbackUrl)
│
├── components/
│   ├── Navbar.tsx                # Navigation + active booking draft resume link
│   ├── BookingModal.tsx
│   ├── BookingChatDrawer.tsx
│   ├── AddressAutocomplete.tsx
│   ├── IntelligentSearchBar.tsx
│   ├── ServiceCard.tsx           # Swipeable gallery, Like (quiet UX + email), Save (snackbar)
│   ├── LoadingState.tsx          # Compact brand crest loader
│   ├── Snackbar.tsx              # Responsive full-width mobile + persistent keyed toast provider
│   ├── ErrorBoundary.tsx
│   ├── SmoothScroll.tsx          # Must wrap AuthProvider inside HashRouter
│   ├── StatBlock.tsx
│   ├── ScrollToTopButton.tsx
│   ├── agent/                    # AgentProfileEditor, CreateServiceModal, ServiceShareModal
│   └── motion/                   # Reveal, RevealGroup, RevealItem, types (MOTION_EASE)
│
├── context/
│   └── AuthContext.tsx           # Global auth state (fetches profile before exposing user to stop 404/onboarding flash)
│
├── services/
│   ├── supabaseService.ts        # All DB & storage operations (TTL cache, typed results)
│   ├── navigationState.ts        # Post-auth destination + BookingDraftState persistence
│   ├── emailService.ts           # Invokes send-email Edge Function (bookings, social service likes)
│   ├── intelligentSearch.ts      # Fuzzy specialist/category search
│   ├── whatsappService.ts        # WhatsApp booking notifications
│   ├── imageOptimizer.ts         # Client image compression before upload
│   └── errorFormatter.ts         # User-friendly error normalization
│
├── lib/
│   └── supabase.ts               # Single Supabase client instance
│
├── hooks/                        # Custom hooks
├── public/images/                # Hosted artwork (about-* & faq-hero-visual.png)
└── supabase/
    ├── functions/
    │   ├── send-email/           # Transactional & social editorial HTML emails
    │   └── send-booking-reminders/
    └── migrations/               # SQL schema, RLS policies, privacy & reminder migrations
```

---

## C3. Routing & Auth Architecture

- Uses **`HashRouter`** (`/#/...`).
- **Routes**:
  `/` (`Home`), `/auth`, `/reset-password`, `/services`, `/services/:id` (`ServiceDetail`), `/book/:serviceId` (`Booking`), `/agents`, `/agent/:id` & `/agents/:id` (`AgentProfile`), `/customer/dashboard` (`CUSTOMER`), `/agent/dashboard` (`AGENT`), `/admin/dashboard` (`ADMIN`), `/about`, `/faq`, `/contact`, `/legal`, `*` (`NotFound`).
- **Role Resolution**: `UserRole.CUSTOMER | UserRole.AGENT | UserRole.ADMIN`, stored in `profiles.user_type`. No self-escalation path exists; `ADMIN` is assigned directly in DB.
- **Provider Order**: `HashRouter -> SmoothScroll -> AuthProvider -> SnackbarProvider`. Never hoist providers above `SmoothScroll`.
- **Auth Redirect Flow**: Protected/booking triggers call `prepareAuthRedirect()` so email login and Google OAuth return the user directly to their intended service/booking page via `consumePostAuthRedirect()`.

---

## C4. Data Layer Pattern (`services/supabaseService.ts`)

- Components never query Supabase raw — all DB/Storage logic belongs in `services/supabaseService.ts`.
- Standard response contract: `{ data: T, error: string | null }` — always check `.error` before reading `.data`.
- Core tables: `profiles`, `agents`, `services`, `bookings`, `reviews`, `booking_messages`, `favorites`/`likes`.

---

## C5. New Feature Checklist

Before writing or committing any change:
- [ ] Read target files before modifying; reuse interfaces in `types.ts` and helpers in `services/`
- [ ] Confirm both **Light Mode** and **Dark Mode** contrast (`dark:` variants paired cleanly)
- [ ] Confirm **Zero Emojis** and **Zero `Sparkles` icons** in code, copy, comments, emails, and commits
- [ ] Confirm **Sentence Case** headlines/eyebrows (no forced `uppercase`, no decorative dots) & **Title Case** CTA buttons
- [ ] Confirm responsive behavior at **360px** mobile and **1280px** desktop with 44px+ touch targets & non-clipped Snackbars
- [ ] Run `npx tsc --noEmit` and `npm run build` with zero errors before finishing
