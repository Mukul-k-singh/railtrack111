# Delivery checklist
- [x] Database and seed
- [x] Identity
- [x] Inventory and reservations
- [x] Passenger and operations screens
- [x] Tracking and checkout
- [x] Security and tests
- [x] Documentation and verification

## Local evidence

The production build, eleven Vitest API integrations on PGlite with native Redis and one React Testing Library journey passed. npm audit reported zero known vulnerabilities in the installed lockfile. The URL, stations, Swagger and tracking endpoints responded. A simulated cancellation remains in the local demo ledger.

## Outstanding verification

- [ ] Run the native PostgreSQL concurrency suite outside the shared-memory restricted shell.
- [ ] Run all four Playwright cases and visually review desktop and mobile layouts. Chrome aborted before the tests started here.
- [ ] Exercise Razorpay capture and webhook delivery with test credentials and verify a contracted tracking feed.


## Regression checks

Simultaneous retries using the same booking key must occupy one seat. In the oversubscription test, 15 passengers occupy 12 confirmed, 2 RAC and 1 waiting position. A direct duplicate insert must fail. Cancellation while an unrelated hold expires previously returned 409. The release transaction now removes expired reservations before queue promotion, and allocation excludes occupied segments until deletion. These checks passed on the embedded database. Use npm run verify:native for the independent PostgreSQL session assertion and browser suite.
