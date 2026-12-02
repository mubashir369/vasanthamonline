# WhatsApp OTP at checkout (Meta WhatsApp Cloud API)

Customers must verify their WhatsApp mobile number with a one-time code before **Place Order** is enabled. The order APIs check this again on the server. Login and registration are unchanged: they still use their own OTP flow in `/api/auth/*`.

## How it works

```
Checkout page                        Server                                     Meta
─────────────                        ──────                                     ────
Send OTP  ──POST send-otp──────────▶ validate +91 number, rate limits
                                     6-digit code (crypto.randomInt)
                                     store HMAC-SHA256(code) for 5 min ───────▶ template "vasantham_login_otp"
                                     set HttpOnly cookie vasantham_checkout_sid       (Copy code button)
Verify OTP ─POST verify-otp────────▶ check hash (max 5 tries), delete code
                                     save CheckoutVerification {session, phone} (30 min)
"WhatsApp Mobile Number Verified"
Place Order ─POST /api/orders──────▶ needs CheckoutVerification for THIS cookie + THIS phone
                                     claims it atomically -> creates order -> deletes it
Pay online ─POST /api/razorpay/create-order ▶ same check; phone + session stored on the Razorpay order
```

Nothing the browser sends (such as `isVerified: true`) is trusted. Verification is tied to the session cookie and to the exact E.164 number, and it can place only one order.

## Environment variables

| Variable | Where | Notes |
|---|---|---|
| `WHATSAPP_ACCESS_TOKEN` | server only | Permanent **System User** token with `whatsapp_business_messaging` (and `whatsapp_business_management` for the template check script). Never `NEXT_PUBLIC_`. |
| `WHATSAPP_PHONE_NUMBER_ID` | server only | The sending number's ID from WhatsApp Manager → API Setup |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | server only | WABA ID, used by the template check script |
| `WHATSAPP_API_VERSION` | server only | e.g. `v27.0` |
| `WHATSAPP_OTP_TEMPLATE_NAME` | server only | Default `vasantham_login_otp` |
| `WHATSAPP_OTP_TEMPLATE_LANGUAGE` | server only | **Must equal the template's approved language** (`en_US`, `en`, …) |
| `OTP_SECRET` | server only | 32+ random characters. Used to HMAC the codes. Different value per environment. |

Generate a secret:

```
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Locally these go in `.env.local`, which is gitignored. On Vercel, add them under **Settings → Environment Variables** (Production and Preview), then redeploy.

`WHATSAPP_GRAPH_BASE_URL` exists only for automated tests against a stand-in API. Leave it unset everywhere.

## Meta configuration

1. **Business Manager → WhatsApp Accounts:** the WABA (`WHATSAPP_BUSINESS_ACCOUNT_ID`) with a registered, verified sending number (`WHATSAPP_PHONE_NUMBER_ID`). The display name must be approved.
2. **Business Settings → Users → System users:** create an admin system user and assign the WhatsApp app and WABA to it. Then **Generate new token** with `whatsapp_business_messaging` and `whatsapp_business_management`, with no expiry. Put the token in `WHATSAPP_ACCESS_TOKEN`. Revoke any token that has been shared in chat or email.
3. **Payment method:** add one to the WABA. Authentication conversations are charged per message in India.
4. **Business verification:** while the business is unverified, Meta limits how many customers you can message per day.

## Creating and approving the authentication template

WhatsApp Manager → **Message templates → Create template**:

- **Category:** Authentication
- **Name:** `vasantham_login_otp`
- **Languages:** e.g. English (US). Note the exact code.
- **Code delivery:** Copy code. Button text e.g. "Copy code".
- **Optional:** "Add security recommendation" and "Add expiry time", set to 5 minutes to match the server.

Submit it. Authentication templates are usually approved within minutes. Then run:

```
node scripts/check-whatsapp-template.mjs
```

It prints the template's **status** (must be `APPROVED`), category, language and button type. It tells you if `WHATSAPP_OTP_TEMPLATE_LANGUAGE` needs changing. The server sends the code as the body parameter and as the parameter of button index 0 (`sub_type: "url"`), which is the format Meta requires for copy-code authentication templates.

## API reference and examples

`POST /api/checkout/whatsapp/send-otp`:

```bash
curl -i -c jar.txt -H "Content-Type: application/json" \
  -d '{"phone":"98950 11223","countryCode":"+91"}' \
  http://localhost:3000/api/checkout/whatsapp/send-otp
# 200 {"success":true,"message":"Code sent on WhatsApp to +91 98950 •••23","phone":"+919895011223","expiresIn":300,"resendIn":60}
# 400 invalid number · 429 cooldown (retryAfter) or rate limit · 502 WhatsApp failure · 503 not configured
```

`POST /api/checkout/whatsapp/verify-otp` (send the same cookie):

```bash
curl -i -b jar.txt -H "Content-Type: application/json" \
  -d '{"phone":"9895011223","code":"123456"}' \
  http://localhost:3000/api/checkout/whatsapp/verify-otp
# 200 {"success":true,"verified":true,"phone":"+919895011223"}
# 400 wrong code (attemptsLeft) / expired / reused · 429 after 5 wrong tries
```

`GET /api/checkout/whatsapp/verify-otp` returns the session's current verification state. `DELETE /api/checkout/whatsapp/verify-otp` clears it; the checkout page calls this when the number is edited.

To place an order with the same cookie:

```bash
curl -i -b jar.txt -H "Content-Type: application/json" \
  -d '{"customerInfo":{"name":"Test","phone":"9895011223"},"deliveryType":"STORE_PICKUP","items":[{"variantId":"<id>","quantity":1}],"paymentMethod":"COD"}' \
  http://localhost:3000/api/orders
# 201 order created (verification consumed) · 403 not verified / different phone / already used
```

## Limits

| Rule | Value |
|---|---|
| Code validity | 5 minutes (MongoDB TTL removes it) |
| Resend cooldown | 60 s per number |
| Sends | 5 per number per hour, 15 per IP per hour |
| Wrong attempts | 5, then the code is deleted |
| Verification lifetime | 30 min, extended when Razorpay payment starts. One order per verification. |

## Manual checkout checklist

- [ ] Checkout with an empty number shows **Place Order** disabled, with the hint "Verify your WhatsApp mobile number above".
- [ ] An invalid number (e.g. `12345`) keeps **Send OTP** disabled. A non-Indian number is rejected by the server.
- [ ] **Send OTP** delivers a WhatsApp message with a **Copy code** button, and the countdown shows "Resend in 60s".
- [ ] A wrong code shows "Incorrect code. N attempts left". Five wrong codes show "request a new code".
- [ ] The correct code shows the green "WhatsApp Mobile Number Verified" badge, and **Place Order** is enabled.
- [ ] Editing the number removes the badge and disables **Place Order** again.
- [ ] Reloading the page keeps the verified state (it comes from the server cookie).
- [ ] A COD order is placed. Going back to checkout requires a new OTP.
- [ ] Razorpay: verify, pay with a test card, and confirm the order is saved as PAID.
- [ ] Closing the Razorpay window shows "Payment was cancelled".

## Files

- `src/lib/checkoutVerification.server.ts`: phone normalization, OTP hashing, cookie session, verification claim/consume
- `src/lib/whatsappCloud.server.ts`: Meta Cloud API sender and error mapping
- `src/lib/models/CheckoutOtp.ts`, `CheckoutVerification.ts`, `CheckoutOtpRequest.ts`: collections with TTL indexes
- `src/app/api/checkout/whatsapp/send-otp/route.ts`, `verify-otp/route.ts`
- `src/components/checkout/WhatsAppPhoneVerifier.tsx`: checkout UI
- Changed: `src/app/checkout/page.tsx`, `src/app/api/orders/route.ts`, `src/app/api/razorpay/create-order/route.ts`
- `scripts/check-whatsapp-template.mjs`: template check
