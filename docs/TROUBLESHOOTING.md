# Troubleshooting AgriMart

Use the [setup guide](START_HERE.md) to check file locations. From the repository root, `npm run health` runs [diagnostics](../scripts/check-health.js). It checks the two local files and network reachability. It cannot validate credentials, database permissions or provider availability.

## Configuration and connectivity

| Symptom | What to check |
| --- | --- |
| Blank page or missing Supabase settings | Compare `frontend/.env` with the [public template](../frontend/.env.example). Restart Vite or rebuild the frontend image after changes. |
| `ERR_NAME_NOT_RESOLVED` | Check the Supabase hostname for a typo or leftover example URL. Verify DNS and connectivity on the development machine. |
| FastAPI fails during settings validation | Check the four required server settings in [the backend template](../backend/.env.example). Process variables override `backend/.env`. |
| API requests return HTML or 404 | Use the API origin without a trailing endpoint, or `/api` with the supplied proxies. The direct health route is [/health](http://localhost:8000/health). |
| Compose reports a missing public variable | Pass `--env-file frontend/.env` to Compose from the root. Ensure the backend file exists separately. |
| Login appears successful but listings fail | A local demo profile can display the dashboard without a verified Supabase session. Confirm the project, actual signed-in account and applicable [database policies](../supabase/README.md). |

## Payments and webhooks

Razorpay Checkout (opening the payment modal, completing a payment, and signature verification via `/payments/verify`) works on any local machine without any tunnel. The verify endpoint sets `paid_at` and locks the escrow — no webhook is required for the core flow.

Webhooks are a **redundant safety net**: they re-write `paid_at` and update refund/payout statuses. They require a public HTTPS URL that Razorpay can reach.

| Feature | Works without a tunnel? |
| --- | --- |
| Payment modal opens and processes | ✅ Yes — browser talks directly to Razorpay |
| Signature verify → escrow Locked | ✅ Yes — handled by `/payments/verify` on the local backend |
| `payment.captured` webhook | ❌ No — Razorpay cannot POST to localhost |
| Refund/payout webhook status updates | ❌ No — same reason |

**For local development without a tunnel:** payment and verification work normally. Skip webhook-dependent features or run them through the Razorpay dashboard test-event replay after setting up a tunnel.

**Setting up a tunnel (each developer does this once):**

1. Download [ngrok](https://ngrok.com/download) and sign in at [dashboard.ngrok.com](https://dashboard.ngrok.com)
2. Claim a free static domain at **Dashboard → Domains**
3. Add your authtoken: `ngrok config add-authtoken YOUR_TOKEN`
4. Start the tunnel: `ngrok http 8000 --url=your-static-domain.ngrok-free.app`
5. Set that URL as the Razorpay webhook endpoint in the Razorpay dashboard: `https://your-domain.ngrok-free.app/payments/webhook`
6. Add `RAZORPAY_WEBHOOK_SECRET=your-secret` to `backend/.env` (match what you entered in Razorpay)

Each developer needs their own ngrok account and their own webhook URL registered in the Razorpay test dashboard. The webhook secret in `backend/.env` must match the one registered for that URL.

**Demo simulation (no webhook needed):** The `/payments/demo/simulate` endpoint walks through pay → dispatch → delivery received → escrow release entirely in-process with no gateway calls. It only runs when `RAZORPAY_KEY_ID` starts with `rzp_test_` and uses a sentinel prefix to prevent it from touching live orders.


- **AgriGemini** handles common prompts locally. A remote reply requires a verified Supabase session. A 401 indicates missing or invalid authentication. A 503 can indicate unavailable session verification, missing server configuration or a provider failure. Check the backend key and model availability.
- **KisanVani** needs microphone permission and browser speech support for speech input. Try text input to isolate microphone problems. The streaming route requires WebSocket forwarding and an authenticated session.
- **Crop Doctor** can return sample results when providers are unavailable. Check the backend Roboflow model, version and weather settings. A sample result does not confirm a successful provider call.
- **Demand forecasts** use a separate [chatbot service](../backend/app/services/chatbot_service.py). Changing Gemini settings will not change its built-in responses.

When sharing a diagnostic report, include the failing route, status code and component. Omit environment files, keys, session tokens and complete WebSocket URLs.
