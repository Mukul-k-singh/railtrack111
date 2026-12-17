# HTTP and socket reference

Open [Swagger UI](http://localhost:5173/docs/) and [OpenAPI JSON](http://localhost:5173/openapi.json). Paths below are relative to /api. Use application/json. Browser writes require session cookies where applicable, Origin matching ORIGIN and X-RailTrack set to 1. For a curl session use a private cookie jar with -c and -b. A validation error returns HTTP 400, authentication 401, insufficient rights 403, missing record 404, conflicts 409 and throttling 429.

| Method and path | Access | Input and behavior |
| --- | --- | --- |
| POST auth/register | Public | name, email, password of at least ten characters and at most 72 bytes |
| POST auth/resend | Public | email requests a replacement verification link for a pending account |
| POST auth/verify | Public | token from development outbox |
| POST auth/forgot, auth/reset | Public | email for recovery, then token and new password |
| POST auth/login | Public | email and password only. Sets JWT cookies on success. Correct credentials with pending verification return 403 and EMAIL_NOT_VERIFIED |
| POST auth/refresh, auth/logout | Cookie | Rotate refresh or revoke sessions |
| GET me, POST me | Signed in | Profile, saved people, notifications or update name |
| POST passengers | Signed in | name, age, preference or remove with saved ID |
| GET stations | Public | Station IDs, codes, names, coordinates |
| GET search | Public | from and to IDs, date YYYY-MM-DD, category, optional q |
| GET payments/config | Public | Public test key when configured and hold duration |
| POST orders | Signed in | UUID key, runId, start, end, category, people, provider |
| POST payments | Owner | orderId and failed flag, plus receipt and signature for test gateway success |
| POST webhook | Signed payload | Raw JSON and X-Razorpay-Signature |
| GET bookings | Owner | Booking and payment history with refunds |
| GET pnr | Owner or admin | pnr query returns assignment and queue positions |
| GET ticket | Owner | pnr query streams PDF for paid bookings |
| POST cancel | Owner or admin | pnr cancels all passengers and simulates refund |
| GET track | Public | number for today's position |
| GET admin/stats | Admin | Counts, net revenue and class breakdown |
| GET admin/list | Admin | model, page, q, filter. Empty strings allowed. Ten rows per page |
| POST admin/save | Admin | model, optional rowId, data matching editor fields, optional remove boolean |

Use station IDs from GET stations. Select one returned search result and copy its run.id, start and end. Supply a new UUID for each distinct checkout. A request example follows.

```json
{
  "key":"8c9a42df-baed-43ef-9992-3f62338f8a10",
  "runId":2, "start":0, "end":4, "category":"3AC",
  "people":[{"name":"Demo Rider","age":30,"preference":"Lower"}],
  "provider":"mock"
}
```

Submit the returned payments[0].orderId to POST payments. Use failed true to simulate decline. Browse GET pnr and download GET ticket after payment. PNR status is private. Category values are Sleeper, 3AC, 2AC, 1AC and Chair Car. Preferences are Any, Lower, Upper, Window and Aisle.

## Optional integrations

Mock mode needs no keys. For Razorpay supply RAZORPAY_KEY_ID beginning with rzp_test_, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Restart the API. Select Razorpay test during booking. Checkout returns a payment ID and signature. The API checks the server order and signature, then fetches the payment to confirm order, amount, currency and capture. The signed payment.captured webhook uses the original request bytes and the same settlement path. Failed checkout can be released. Captures arriving after expiry require manual test reconciliation. There is no remote refund call. The local app does not expose a public webhook. Reference the [checkout guide](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) and [webhook validation](https://razorpay.com/docs/webhooks/validate-test/).

For authorized tracking, configure TRACK_URL with the exact HTTPS endpoint and TRACK_TOKEN with a bearer credential. The adapter sends GET with a number query. It expects a normalized response with lat, lng, zero-based last reached index, fraction in [0,1] to next station, delay in minutes, UTC ISO actual and expected timestamps or null, UTC updated timestamp and boolean reported. Only use a feed whose route matches the demo service mapping. Adapt backend/tracking.ts for a vendor-specific contract. No vendor endpoint is assumed. Two attempts with 2.2-second timeouts, a 30-request per minute Redis budget, 15-second success cache and 30-second failure cache bound calls. Missing or unusable data switches to labeled simulation.

Socket.IO clients connect with auth.number as a five-character string. Listen for position and unavailable. Each update includes mode, station list, progress and timestamps. Use the mode field to distinguish reported and estimated positions. The demo repeats its route. The orange marker follows straight lines between stops.
