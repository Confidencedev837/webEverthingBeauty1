---
name: authentic-media-and-cutouts
description: >-
  Use this skill when generating or editing studio cutout category images,
  removing image backgrounds, adding specialist photo/video upload inputs, or
  updating media editing and Supabase Storage cleanup in Everything Beauty.
---

# Authentic Media, Zero-Halo Cutouts & Storage Cleanup

Follow these procedures for both editorial studio cutout assets and user-uploaded work media.

## 1. Crisp Corner-Anchored Studio Cutouts
1. **Generate or shoot on a flat, uniform background**:
   - Default to solid pure white (`#FFFFFF`) with zero shadows, gradients, or props.
   - If the subject has bright white details (e.g., French nail tips, white lace), use a **hue-separated flat soft tint** (such as sage-mint `#DFF1EB`) so background removal never eats subject highlights.
   - Anchor the subject flush to the bottom edge (or bottom-right edge) with generous clean margin on the top-left for card typography.
2. **Extract transparent WebP with zero bright halo**:
   - Run a connected-component flood fill starting only from image borders matching the sampled top-left background color (protects interior bright eyes, teeth, and clothing).
   - For tinted backgrounds, guard the mask by hue difference (e.g., `G - R >= 7` for mint) so warm/neutral whites stay 100% opaque.
   - Apply a gentle 1 px alpha trim (`MinFilter(3)` blend) + soft boundary feather (`GaussianBlur(0.65)`) + **color decontamination** on semi-transparent edge pixels:
     `fg = clip((observed - (1 - alpha) * bg) / max(alpha, 0.22), 0, 255)`.
   - Crop tightly while keeping the bottom edge flush, resize to ~440 px max height for crisp Retina rendering, and save as optimized `.webp` (`quality=92`, target `<= 70 KB`) under `public/images/categories/`.
3. **Mandatory visual verification**:
   - Composite every extracted `.webp` onto **both** its light-mode and dark-mode pastel card backgrounds in a preview sheet and inspect it with `read_file` to confirm zero halo, zero chewed white tips, and zero trapped background pockets before shipping.

## 2. Authentic Work Notice on Every Specialist Upload
- Render `<AuthenticWorkNotice />` (`components/agent/AuthenticWorkNotice.tsx`) at **every** surface where specialists upload photos or videos of their work (use `compact` inside small modals).
- Keep the tone warm, encouraging, and clear: real shots of their own work win better bookings; AI-generated photos/videos, stock images, or stolen work bring bad leads, disappoint clients, and can lead to account banning.
- Use the card-free left amber accent stripe (`border-l-2 border-amber-400`) and `ShieldAlert` icon — never harsh red all-caps legal boxes.
- Require an explicit real-work confirmation checkbox before publishing a new service.

## 3. Zero Storage Waste (Cleanup Lifecycle)
- Whenever a specialist **replaces or removes** media on an existing service (`EditServiceModal.tsx`), call `deleteMediaFromStorage(removedUrls)` after saving.
- Whenever a user **removes a freshly uploaded file** or **discards an unsaved form**, immediately call `deleteMediaFromStorage` on those newly uploaded URLs so orphan files never pile up in Supabase Storage.
- Compress photos and videos silently client-side (`prepareMediaForUpload` / `compressImageForUpload`) before upload; **never** tell users in UI labels, progress states, or snackbars that their media is being compressed, shrunk, or optimized (never show `"Optimizing..."` or `"14 MB -> 2 MB (85% smaller)"` — just show calm `"Uploading..."` and `"Added"` so users never worry their photo/video quality is being degraded). Validate file signatures and size caps with humanized snackbar errors.

## 4. Consistent Media Framing Across the App
- **Mobile booking/feed rows**: Maintain a consistent `4:3` ratio (or full-height left edge thumbnail in horizontal ledger rows) so text never orphans.
- **Specialist profile post grid**: Edge-to-edge zero-gap 3-column grid (Instagram feel) with cleanly rounded prices.
- **Whole-card interactivity**: Make service cards fully tappable to open details, stopping event propagation on nested action buttons (`Book Now`, like, save, share).
- Confirm all referenced local asset paths exist in `public/images/` and run `npx tsc --noEmit --pretty false` + `npm run build` before finishing.
