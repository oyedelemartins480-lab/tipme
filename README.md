# Tip Me

A free "buy me a coffee" for Nigerian creators and developers. Supporters tip in naira by bank transfer, card or USSD (and by international card from abroad). Paystack **splits every payment at payment time**, so the creator's share settles straight to their bank account and the platform never holds a balance.

Creators add it to their own website with one line:

```html
<script async src="https://YOUR-HOST/embed.js" data-handle="yourname"></script>
```

## How it works

1. A creator signs in with Google, picks a page name, and adds a bank account. The account name is resolved through Paystack and confirmed by the creator, then a Paystack **subaccount** is created.
2. A supporter opens `/<handle>` (or the embedded pop-up), picks an amount and pays on Paystack's checkout.
3. Each payment is created with `subaccount`, `bearer: subaccount` (the creator bears Paystack's fee, so the platform can never end up owing money) and an optional flat `transaction_charge` (the supporter's optional tip to the platform).
4. A tip is marked **paid** only after Paystack's signed webhook (`x-paystack-signature`, HMAC SHA-512) or the verify endpoint confirms the amount, currency and subaccount. Processing is idempotent by reference.

## Stack

Cloudflare Worker + D1 + static front end, no build step. Vanilla JS. Free tier friendly.

| Path | What |
| --- | --- |
| `src/index.ts` | Worker: API, auth, Paystack, webhook |
| `public/assets/tip.js` | Public tip page and embed content |
| `public/assets/app.js` | Creator dashboard (tips, add to your site, settings) |
| `public/embed.js` | The script creators paste on their site |
| `public/assets/shared.js` | Fee maths and validation shared by server and browser |
| `scripts/mock-paystack.mjs` | Offline fake of the Paystack endpoints we use |
| `scripts/test.mjs` | End-to-end API tests |

## Run it locally (no accounts needed)

```bash
npm install
cp .dev.vars.example .dev.vars          # then uncomment PAYSTACK_BASE to use the mock
npm run db:local
npm run mock                            # fake Paystack on :8788
npm run dev                             # app on :8787
npm test                                # in another terminal
```

`DEV_LOGIN=1` adds a "Dev sign-in" button on localhost only.

## Deploy

```bash
npx wrangler d1 create tip-me           # paste the id into wrangler.toml
npm run db:remote
npx wrangler secret put SESSION_SECRET
npx wrangler secret put PAYSTACK_SECRET_KEY   # sk_test_... first, sk_live_... to go live
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npm run deploy
```

Then, in the Paystack dashboard, set the webhook URL to `https://YOUR-HOST/api/paystack/webhook`, and add `https://YOUR-HOST/auth/callback` to the Google OAuth client's redirect URIs. Optional: `RESEND_API_KEY` for email alerts to creators.

## Before going live

- Check Paystack's current pricing in `public/assets/shared.js` (`paystackFee`).
- Confirm with Paystack that subaccount split payments are enabled on your live account and that international cards are on.
- Have the Terms and Privacy pages reviewed by a lawyer.
