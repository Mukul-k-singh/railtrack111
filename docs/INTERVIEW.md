# Engineering walkthrough

**Why check availability twice?** Search is read-only and can be stale immediately. The hold must read again after acquiring the run lock. A database uniqueness constraint is the final safeguard.

**What if two passengers click simultaneously?** On native PostgreSQL the second transaction waits on the same run row. It sees committed reservations before allocating. If the first rolls back the seat is available. In the test suite fifteen requests for seats arrive in three concurrent groups. Twelve are confirmed, two enter RAC and one waits. The embedded test serializes connections, so run the native variant to check independent sessions.

**Why combine SQL and Redis?** SQL records the durable ticket and physical inventory. Redis supports short leases, caching and upstream rate limits. A Redis TTL avoids a permanent abandoned lock. A separate SQL deadline and sweep avoid relying on keyspace notifications. A cache outage prevents new settlement. A failed SQL commit can leave a temporary Redis lock until expiry.

**How does promotion work?** Order eligible entries by priority and queue ID. Check the full requested segment, then assign a seat or advance into RAC as capacity permits. A shorter trip may fit when an older longer one cannot. The local RAC model has no shared physical berth.

**What prevents duplicate charges?** The unique user and key pair identifies a booking retry. There is one payment per booking. The signed provider callback and authenticated webhook both lock the run and observe the payment state. A repeated successful callback does not issue another ticket. A process crash between external order creation and SQL commit can still leave an unused external test order.

**How is a stolen session limited?** HttpOnly prevents direct JavaScript cookie reads. SameSite, Origin checks and a custom header defend writes. A rotated refresh digest rejects replay and an account version change invalidates old access tokens. A compromised active browser still has considerable authority.

**Why combine REST and WebSockets?** REST returns a snapshot for initial rendering. Room broadcasts keep observers synchronized without polling from every browser. After a disconnect the UI shows a snapshot until the next position. External cache age and timestamps matter when distinguishing estimates from real reports.

**What would you measure next?** Compare concurrent holds on one popular run with requests across independent runs. Inspect lock waits, queue scan counts and p95 settlement latency. Exercise expiry while a payment is in flight and compare each reservation row with the corresponding ticket state.
