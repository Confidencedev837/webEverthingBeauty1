# Payout Protection, 14-Day Bank Cooldown & Terms Consent

Universal company rules across Everything Beauty — apply everywhere payouts, bank settings, auth, or legal copy are touched:

## 1. 14-Day Bank Account Update Cooldown
- Beauty specialists can update their saved payout bank account details **at most once every 14 days**.
- Enforce this **on the server** (Postgres trigger on `public.profiles` tracking `bank_details_updated_at`), never only in client UI.
- Preserve the existing 20-day new-account verification hold for brand-new accounts alongside the 14-day update cooldown.
- On the Payouts tab (`pages/AgentDashboard.tsx`), show a calm, plain-language note stating when the bank account can be edited again and why the rule exists (protecting earnings from unauthorized changes).

## 2. Payment Protection (Escrow) Notice
- Always explain payment protection clearly in human language on the specialist Payouts tab and in `pages/Legal.tsx`:
  - Client payments are held safely by Everything Beauty until the appointment is completed.
  - If a client cancels or a specialist declines a paid booking, the funds remain protected and are refunded according to platform policy.
  - Earnings from completed bookings unlock for manual withdrawal **2 hours after the service ends**.

## 3. Terms & Conditions Consent (Including Google Sign-In / Sign-Up)
- Keep the Auth screen clean like major platforms (Stripe, Airbnb, Google): **never dump full legal text** on the login/signup page.
- Display a concise acceptance checkbox with clickable links to `/terms` and `/privacy` (`"I agree to the Terms of Service and Privacy Policy"`).
- **Mandatory even for Google OAuth / Google One Tap**: gate both the custom Google button and the overlaid Google Identity iframe (`pointer-events-none` when unchecked + callback check) until the user accepts, and persist `terms_accepted_at` and `terms_version` (`CURRENT_TERMS_VERSION` in `constants.ts`) in `public.profiles`.
