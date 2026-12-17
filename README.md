# RailTrack

A local railway booking lab with fictional schedules, accelerated train positions and test payments. Tickets are invalid for travel. Use invented passenger data. Requires Node 22, npm and Redis. Native PostgreSQL is the primary database. The checked-in migration is also usable by the optional embedded demo.

## Quick tour

Visit [RailTrack](http://localhost:5173) and search New Delhi to Mumbai Central for tomorrow, 3AC. Pick Meridian Express, add one or more people and review your hold before simulating payment. Use My trips for receipts, PDFs and cancellations. Look up your own ten-digit PNR. Try [train 81001](http://localhost:5173/track?number=81001) for accelerated movement. From the admin account use Operations, select trainRun, filter by train ID and edit today's delay. Use [Swagger](http://localhost:5173/docs/) for the API.

| Role | Login | Password |
| --- | --- | --- |
| Passenger | user@railtrack.test | DEMO_PASSWORD from the first seed |
| Administrator | admin@railtrack.test | Same local demo password |

The generated workspace already has a private .env. Run `grep '^DEMO_PASSWORD=' .env` to display the local value. Existing seeded accounts retain their original hashes. Registrations and password recovery append private 30-minute links to .local/mail.txt. Open the entire link including the fragment, then submit the form. Use Resend verification link after signing in with an unverified account. This replaces the previous link. Forgot password also resends verification for unverified accounts.

## Existing workspace

If the demo is already running, open the link above. For a restart with the supplied local environment, start native Redis and run `npm run demo` from the repository root. Stop the previous process with Ctrl+C first. This launches Vite, a loopback-only PGlite instance on 55439 and Express. Use one API process. Restart both the database and API together to avoid prepared-statement conflicts.

## Fresh native install on Apple Silicon

Run the commands from the project root. Homebrew's versioned PostgreSQL creates a cluster on installation. If Redis is already running, reuse it. Keep both services local.

```sh
brew install node@22 postgresql@16 redis
export PATH="$(brew --prefix node@22)/bin:$(brew --prefix postgresql@16)/bin:$PATH"
brew services start postgresql@16
brew services start redis
pg_isready
redis-cli ping
createdb railtrack
npm ci
umask 077
sed -e "s#://localhost:5432#://$USER@localhost:5432#" \
    -e "s/^JWT_SECRET=/JWT_SECRET=$(openssl rand -hex 32)/" \
    -e "s/^DEMO_PASSWORD=/DEMO_PASSWORD=$(openssl rand -hex 8)/" .env.example > .env
npm run db
npm run dev
```

Only generate .env on a fresh install. For this existing checkout, preserve JWT_SECRET and DEMO_PASSWORD and set DATABASE_URL to the native database instead. If PostgreSQL requires authentication, supply the correct role and URL-encoded password in the connection string. For limited memory use a connection_limit of 4 in the URL. Production compilation runs separately from the dev servers. No background build watcher is needed.

The db command runs `npx prisma generate`, `npx prisma migrate deploy`, and `npm run seed`. Seed includes 20 stations, 15 fictional services, 75 coaches, 900 seats and 61 dates per service. Rerun seed to extend the dates. Seed upserts the demo catalog, including deleted demo services. The API alone runs via `npm run api` on 127.0.0.1:4000. Vite runs via `npm run web` on localhost:5173. Use the exact configured browser origin for authentication.

### Optional embedded mode on a fresh copy

Install Node, Redis and npm dependencies as above. Generate .env once, set DATABASE_URL to `"postgresql://postgres@127.0.0.1:55439/postgres?connection_limit=1"`, run `npx prisma generate` then `npm run demo`. This applies the initial SQL to a new .local/data directory and seeds during startup. Do not run native migration or seed commands against an active embedded server. This mode is for functional checks. It serializes database access and does not model independent PostgreSQL clients.

## Verification

Run `npm run verify:native` on macOS with Redis running, Chrome installed, a configured .env, and PostgreSQL tools on PATH (the existing workspace also includes local native binaries). This starts a password-protected verification cluster at 127.0.0.1:55441 using .local/verify-postgres. Each run creates a distinct schema and uses an eight-connection pool. The test deliberately holds one TrainRun row while three other sessions queue. It requires at least three blocked PostgreSQL sessions, 48 unique segment rows for twelve seats across four legs, and a database rejection of an attempted duplicate. After the API suite passes, a separate API and Vite instance on ports 4011 and 5181 serve the desktop and mobile Playwright projects. See .local/native-check.log and test-results for failures. The runner stops its app processes, leaving the isolated PostgreSQL server available for inspection. Stop it with `pg_ctl -D .local/verify-postgres -m fast stop` using the matching binaries.

- `npm run build` runs strict TypeScript checks and builds frontend/dist.
- `npm test` uses Redis plus a new in-memory PGlite database on 55440. It appends development mail to the local outbox. Leave real provider variables unset.
- Native concurrency verification uses a fresh empty disposable database. Run `createdb railtrack_test`, then `DATABASE_URL="postgresql://$USER@localhost:5432/railtrack_test" npx prisma migrate deploy`, then `TEST_DATABASE_URL="postgresql://$USER@localhost:5432/railtrack_test" npm test`. Never use a populated database for this suite. It creates users, holds, payments, cancellations and other test records.
- With the app running, run `npm run ui` for a React Testing Library journey and `npm run e2e` for desktop and mobile Playwright checks using installed Google Chrome. These use the demo account, create cancelled test tickets and invalidate its previous session.
- Run `npm audit` to check the current lockfile.

## Troubleshooting and boundaries

A missing PONG means the API cannot start. Check REDIS_URL. Check pg_isready and DATABASE_URL for Prisma connection errors. A port collision on 5173 requires stopping the previous local server. A 403 on POST often means the origin differs from ORIGIN. If no trains appear, check direction, class, date, filter and operating days. Only the demo routes exist. The departure date is local to the boarding stop. OSM tiles need internet connectivity. The text itinerary remains available offline with local services running.

This is a single-process development application. One refresh session is retained per account. Redis is required for checkout. Queue capacity, fares, route paths and delay calculations are simplified. Cancellations cover the whole ticket before departure. All refunds are local ledger entries. There is no external email delivery or official railway integration. The external provider paths require separate sandbox verification. See docs for details.

## Project map

- frontend/ contains React pages, shared controls, Leaflet, the original landscape SVG, styles and Vite configuration.
- backend/ contains Express routes, authentication, inventory, payments, tracking, administration, Prisma data access, migration and seed.
- tests/ contains API, DOM and browser checks.
- docs/ contains [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [API](docs/API.md), [interview guide](docs/INTERVIEW.md) and [checklist](docs/IMPLEMENTATION_PLAN.md).
