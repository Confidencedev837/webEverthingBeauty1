# Everything Beauty — Cloudflare R2 Media Gateway Worker

This Worker connects Everything Beauty's public image & video uploads (`avatars`, `banners`, `gallery`) to **Cloudflare R2** (`10 GB` free storage, `1M` free writes/month, `10M` free reads/month, **$0 egress fees**).

## One-Time Activation Checklist (Cloudflare Dashboard)
1. Enable R2 on your Cloudflare account (`https://dash.cloudflare.com/f0b1d3fc384cc388af4ea851ad56e44a/r2/overview`).
2. Open **Workers & Pages** once so Cloudflare creates your `*.workers.dev` subdomain (or connect `media.everythingbeauty.app` as a custom route once DNS is on Cloudflare).
3. Tell your agent `"R2 is enabled — deploy the media gateway"` and it will automatically:
   - Create the `everything-beauty-media` R2 bucket in Cloudflare
   - Deploy `workers/eb-media-gateway/src/index.ts` with `MEDIA_BUCKET`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` bindings
   - Set `VITE_MEDIA_GATEWAY_URL` on Vercel and redeploy — switching all new photos and videos onto Cloudflare R2 with zero downtime while keeping existing Supabase URLs working seamlessly.

## Security Guarantees
- Verifies the caller's Supabase Auth JWT before accepting uploads or deletes.
- Enforces `${userId}/${folder}/...` key scoping so users can never overwrite or delete another user's files.
- Validates real leading magic bytes server-side (rejects disguised HTML, SVG, or executable payloads).
- Never stores private KYC ID documents (those remain exclusively in Supabase's private `kyc_documents` bucket).
