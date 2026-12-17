# Architecture

```mermaid
flowchart LR
  UI[React Router and TanStack Query] -->|Axios via Vite| API[Express]
  UI <-->|Socket.IO| T[Tracking rooms]
  API --> Auth[JWT cookies and roles]
  Auth --> Engine[Run transaction]
  Engine -->|Prisma| PG[(PostgreSQL)]
  Engine -->|Timed segment leases| R[(Redis)]
  API -->|Station cache| R
  API --> Pay[Mock or Razorpay test]
  Pay --> Engine
  T --> PG
  T --> R
  T --> Feed[Simulation or configured provider]
```

The browser uses relative API and socket paths. Vite forwards those to the loopback API. The server owns fares, passenger states and all seat writes. backend/http.ts registers route policies, request logging, JSON limits and CSRF checks. Feature modules register request handlers and implement their services. Prisma provides typed repositories, with shared projections and inventory functions reused across requests. backend/server.ts binds Socket.IO and error handling. The frontend isolates station search, payment, account, admin and tracking views. The map loads on demand.

## Reservation protocol

1. The client submits a UUID, class, run, ordered segment bounds and up to six passengers. The database serializes inventory changes using SELECT FOR UPDATE on the run. An identical replay returns the same order. Reusing the key with a different itinerary fails.
2. Expire stale holds and promote eligible passengers first. A seat must cover every leg. Prefer the requested berth, then any available seat. Allow two overlapping RAC positions per class, followed by waiting entries. Queue order uses creation IDs within a priority tier.
3. Persist the booking and pending payment in the same transaction. A Redis script atomically claims a PNR key and initially allocated segment keys with a common expiry. Failure rolls back SQL. Redis and PostgreSQL do not share a commit protocol. Orphan keys time out. PostgreSQL remains authoritative for seats, including promotions made after a hold was created.
4. Settlement verifies ownership and provider evidence, locks the run again and checks the SQL deadline plus Redis key. A second successful submission is harmless. Failure frees inventory. A periodic sweep reclaims abandoned orders every ten seconds. The next order also triggers cleanup.
5. Cancellation releases all legs, records a unique simulated refund, updates passenger status and promotes eligible passengers in the same transaction. A promoted paid passenger receives an in-app notification.

## Identity and operations

Bcrypt hashes passwords. Expiring, single-use mail tokens and refresh tokens are stored as SHA-256 digests. Access JWTs last 15 minutes. Refresh lasts seven days and rotates with a conditional update. Logout and password reset invalidate the account session version. Each request checks current role, verification and disabled state. Cookies are HttpOnly and SameSite Strict. Secure is enabled for HTTPS origins. Local HTTP uses the loopback exception in configuration. POST requires a matching Origin and custom header. The raw payment webhook uses a separate HMAC check. Helmet, CORS, request limits, React escaping and Zod protect input boundaries. Application logs omit payloads and cookies.

The admin editor uses whitelisted models and fields. Create a route, append consecutive stops from zero, then add a train, schedule, coaches and seats. Departures are minutes after midnight IST. Operating days use Sunday zero. Fares apply per adjacent stop and category. Use a new service for structural changes after tickets exist. Retire services by clearing active. Avoid concurrent catalog maintenance during bookings. Admin controls are intended for a trusted local operator.

Socket rooms are grouped by number. A three-second timer samples subscribed services once per room. An eight-second dwell and 82-second transit per leg make the demo observable. Delay includes an operator adjustment and small deterministic variation. Arrival timestamps refer to the simulation clock. No real train timetable is inferred. External positions and timestamps come directly from configured reports. Scaling to multiple processes would require coordinated room broadcasts, rate limits and maintenance jobs.
