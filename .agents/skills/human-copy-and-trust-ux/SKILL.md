---
name: human-copy-and-trust-ux
description: >-
  Use this skill when writing UI copy, snackbars, empty states, emails, social
  share previews, destructive confirmation modals, privacy-sensitive views, or
  planning token-efficient multi-step engineering tasks in Everything Beauty.
---

# Human Copy, Trust UX & Token-Smart Workflow

Apply these standards whenever crafting user-facing text, safety flows, emails/shares, or coordinating changes.

## 1. 100% Humanized Conversational Voice & Unified Terminology
- **Unified platform terminology (non-negotiable)**: Always call service providers **Beauty Agents** (singular: **Beauty Agent**, compact nav link: `Agents`). Never mix in `Specialist`, `Beauty Professional`, `Professional` (as a person noun), `Beauty Expert`, or generic `Verified Artists` / `Active Artists` (keep specific craft titles like `makeup artist` or `hairstylist` only when naming a trade). Refer to buyers as **Customers** in agent/admin/auth/email contexts, and **never** stamp a `"Customer"` or `"Client"` role badge/label on a regular customer's own Navbar, Dashboard header, or Account/Profile page — keep their own UI completely natural (`Dashboard`, `Edit Profile`, their name & avatar).
- **Calm, non-creepy tone**: Never over-use the user's first name across consecutive steps (at most once at a natural milestone), never write fake flattery (`"Looking sharp"`), invented conversion stats (`"3× more bookings"`), or manipulative loss-framing. Use everyday labels (`Address`, not `Location`).
- **Plain functional placeholders**: Never invent fake persona names, business handles, or emails in placeholders (`"Amaka Okafor"`, `"Kola Cuts"`, `"yourname@gmail.com"`). Use direct prompts (`"First and last name"`, `"Your business or brand name"`, `"Street, estate, or area"`, `"Enter your email"`).
- **Honest previews & defaults**: Never pre-fill a Beauty Agent's service category (e.g., `Hair Styling & Braids`) or display a verified badge/bio before they actually select their category and complete verification.
- **Zero developer jargon**: Never expose terms like `pipeline`, `Supabase`, `RPC`, `database`, `webhook`, `NUBAN`, or raw error codes/stack traces in UI copy, snackbars, empty states, or emails. Translate failures into calm, plain next steps.
- **Natural casing**: Sentence case for headings, descriptions, hints, notices, and email titles (zero unnecessary `uppercase`). Title Case for buttons and primary CTAs (`Book Now`, `Go Back`, `Publish Service`).
- **Zero emojis and zero `<Sparkles />`**: Never put emojis in UI, emails, logs, comments, or docs. Use `lucide-react` SVG icons only, and never use `<Sparkles />`.
- **Human-relative dates & times**: Never render raw ISO dates (`2026-12-03`) or `:00` seconds (`12:00:00`). Format relative to today (`Today at 11:00 AM`, `Tomorrow`, `Yesterday`, `Dec 3 · 11:00 AM`).

## 2. Trust, Safety & Discretion
- **Custom destructive confirmations**: Guard every irreversible or destructive action (cancel booking, delete service, remove media, discard unsaved form, sign out, withdraw payout) with `<ConfirmActionModal />` (`components/ConfirmActionModal.tsx`):
  - Phrase the question as `"Are you sure you want to <action>?"`.
  - **`Go Back`** on the **left**, colored rounded **`Yes, <Action>`** on the **right**.
  - Never use browser `window.confirm()` or `alert()`.
- **Discreet internal rules**: Never expose internal moderation or storage mechanics to users (e.g., `"Permanent Platform Record"`, `"booking evidence"`, `"stored permanently"`).
- **Phone privacy**: Never show Beauty Agent phone numbers, `tel:` links, or `wa.me` direct-contact links to customers, and never display banners/pills announcing that phone numbers are hidden. In-app chat is the sole contact channel.
- **Always use Snackbar for errors (zero scroll-up banners)**: Always surface form validation, auth, rate-limit, and API error feedback through `useSnackbar()` (`showSnackbar(..., 'error')`, rendered fixed at `z-[9999]` above every modal, sheet, and drawer) so users immediately see why an action did not go through without scrolling up. Never place red error alert banners at the top of a form where mobile/scrolled users miss them.
- **Photo/document upload verification UX**: Every upload control (Government ID, live selfie, portfolio media) must:
  1. Validate real image content (magic bytes, file size cap, decoded minimum resolution) instead of trusting extensions.
  2. Block duplicate identical uploads when two distinct photos are required (e.g., uploading the same photo for both ID and live selfie).
  3. Show an immediate **live thumbnail preview** (strictly `rounded-full aspect-square` for selfies/avatars), upload spinner, explicit emerald confirmation (`Uploaded safely`), and inline error text right on the row.
  4. Never store private verification documents in public buckets; store paths in private storage (`kyc_documents`) with owner + admin RLS and temporary signed URLs.
- **Actionable admin moderation & communication**: Every admin approval/decline flow must provide side-by-side full-resolution photo inspection, selectable + custom decline reasons saved to the database and emailed to the user, and a direct `"Email Beauty Agent"` option so admins can explain issues clearly.
- **No false financial copy**: Never display misleading refund/credit figures for bookings that were never paid.

## 3. Emails & Rich Social Link Previews
- **Editorial HTML emails** (`supabase/functions/send-email/index.ts`): Warm, card-free layout with generous whitespace, real service media thumbnails where relevant, zero all-caps eyebrows, and preserved deep-link redirects through sign-in so users land on the exact target page after authenticating.
- **Share previews** (`api/share.ts`): Pull real DB columns (e.g., `years_exp`, `services.image_url`), write concise human-readable OG titles/descriptions with price/specialist context, and include WhatsApp, TikTok, Instagram, and Copy Link options inside a compact spring sheet (`ServiceShareModal.tsx`).

## 4. Token-Smart Execution & Safe Verification
- Delegate small, read-only searches, caller audits, and taste-compliance checks to `flash_lite` subagents (`invoke_subagent` with `Model: 'flash_lite'`) to conserve tokens.
- Keep edits local for Wi-Fi phone testing (`http://<lan-ip>:3002`) unless the user explicitly asks to deploy to Vercel production (`vercel --prod`).
- Never report completion until `npx tsc --noEmit --pretty false` and `npm run build` exit with code `0`, and present verified results concisely with clickable `file://` links.
