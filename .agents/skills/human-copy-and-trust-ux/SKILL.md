---
name: human-copy-and-trust-ux
description: >-
  Use this skill when writing UI copy, snackbars, empty states, emails, social
  share previews, destructive confirmation modals, privacy-sensitive views, or
  planning token-efficient multi-step engineering tasks in Everything Beauty.
---

# Human Copy, Trust UX & Token-Smart Workflow

Apply these standards whenever crafting user-facing text, safety flows, emails/shares, or coordinating changes.

## 1. 100% Humanized Conversational Voice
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
- **Phone privacy**: Never show specialist phone numbers, `tel:` links, or `wa.me` direct-contact links to customers, and never display banners/pills announcing that phone numbers are hidden. In-app chat is the sole contact channel.
- **Persistent, non-clipped validation**: Surface required-field validation errors in the responsive `useSnackbar()` toast (full-width safe-area on mobile, keyed deduplication so duplicates never stack).
- **No false financial copy**: Never display misleading refund/credit figures for bookings that were never paid.

## 3. Emails & Rich Social Link Previews
- **Editorial HTML emails** (`supabase/functions/send-email/index.ts`): Warm, card-free layout with generous whitespace, real service media thumbnails where relevant, zero all-caps eyebrows, and preserved deep-link redirects through sign-in so users land on the exact target page after authenticating.
- **Share previews** (`api/share.ts`): Pull real DB columns (e.g., `years_exp`, `services.image_url`), write concise human-readable OG titles/descriptions with price/specialist context, and include WhatsApp, TikTok, Instagram, and Copy Link options inside a compact spring sheet (`ServiceShareModal.tsx`).

## 4. Token-Smart Execution & Safe Verification
- Delegate small, read-only searches, caller audits, and taste-compliance checks to `flash_lite` subagents (`invoke_subagent` with `Model: 'flash_lite'`) to conserve tokens.
- Keep edits local for Wi-Fi phone testing (`http://<lan-ip>:3002`) unless the user explicitly asks to deploy to Vercel production (`vercel --prod`).
- Never report completion until `npx tsc --noEmit --pretty false` and `npm run build` exit with code `0`, and present verified results concisely with clickable `file://` links.
