import { beforeAll, afterAll, it, expect } from "vitest";
import request from "supertest";
import { randomUUID, createHmac } from "node:crypto";
import { io } from "socket.io-client";
import "dotenv/config";
// @ts-expect-error Local compatibility harness is plain JavaScript
import { local } from "../backend/localdb.mjs";
let stop: any,
  runtime: any,
  db: any,
  agent: any,
  app: any,
  origin: string,
  url: string,
  journey: any;
const post = (path: string, data: any = {}) =>
  agent
    .post("/api/" + path)
    .set("Origin", origin)
    .set("X-RailTrack", "1")
    .send(data);
beforeAll(async () => {
  process.env.DATABASE_URL =
    process.env.TEST_DATABASE_URL ||
    "postgresql://postgres@127.0.0.1:55440/postgres?connection_limit=1&application_name=" +
      randomUUID();
  if (!process.env.TEST_DATABASE_URL) stop = await local(55440, true);
  const base = await import("../backend/base");
  db = base.db;
  origin = base.env.ORIGIN;
  await import("../backend/seed");
  const server = await import("../backend/server");
  runtime = await server.start(0);
  app = (await import("../backend/http")).app;
  url = "http://127.0.0.1:" + runtime.server.address().port;
  agent = request.agent(app);
  const stations = await db.station.findMany({ orderBy: { id: "asc" } });
  journey = {
    from: stations[0].id,
    to: stations[4].id,
    date: base.day(4),
    category: "3AC",
    q: "81001",
  };
}, 90000);
afterAll(async () => {
  await runtime?.close();
  await db?.$disconnect();
  await stop?.();
});
const login = (role: string) =>
  post("auth/login", {
    email: role + "@railtrack.test",
    password: process.env.DEMO_PASSWORD,
  });
it("rejects missing CSRF header and guards admin", async () => {
  await request(app).post("/api/orders").send({}).expect(403);
  await agent.get("/api/me").expect(401);
  await login("user").expect(200);
  await agent.get("/api/admin/stats").expect(403);
  await post("auth/refresh").expect(200);
});
const find = async () =>
  (await agent.get("/api/search").query(journey).expect(200)).body[0];
let v: any;
it("searches by date, number, stations and class", async () => {
  v = await find();
  expect(v.available).toBe(12);
  expect(v.fare).toBe(1380);
});
const order = (count: number, key = randomUUID(), start = 0, end = 4) =>
  post("orders", {
    key,
    start,
    end,
    runId: v.run.id,
    category: "3AC",
    provider: "mock",
    people: Array(count).fill({
      name: "Test Traveller",
      age: 30,
      preference: "Lower",
    }),
  }).expect(200);
const pay = (b: any, failed = false) =>
  post("payments", { orderId: b.payments[0].orderId, failed }).expect(200);
it("prevents duplicates, reuses disjoint segments, releases failed payments", async () => {
  const key = randomUUID();
  const a = (await order(1, key, 0, 1)).body,
    b = (await order(1, randomUUID(), 1, 3)).body;
  expect((await order(1, key, 0, 1)).body.pnr).toBe(a.pnr);
  expect(a.bookingPassengers[0].seatReservations[0].seatId).toBe(
    b.bookingPassengers[0].seatReservations[0].seatId,
  );
  expect((await pay(a, true)).body.status).toBe("Failed");
  await pay(b, true);
});
it("collapses simultaneous retries of one checkout", async () => {
  const key = randomUUID();
  const results = await Promise.all(
    Array.from({ length: 5 }, () => order(1, key)),
  );
  expect(new Set(results.map((x) => x.body.pnr)).size).toBe(1);
  expect((await find()).available).toBe(11);
  await pay(results[0].body, true);
  expect((await find()).available).toBe(12);
});
it("serializes competing orders, allocates RAC and promotes a waiting passenger", async () => {
  const submit = () => Promise.all([order(6), order(6), order(3)]);
  let pending: ReturnType<typeof submit> | undefined;
  let blocked = 0;
  if (process.env.TEST_DATABASE_URL) {
    // Hold the target row until all three independent API sessions are waiting.
    await db.$transaction(
      async (tx: any) => {
        await tx.$queryRaw`SELECT id FROM "TrainRun" WHERE id=${v.run.id} FOR UPDATE`;
        pending = submit();
        pending.catch(() => {});
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          await tx.$queryRaw`SELECT pg_stat_clear_snapshot()::text`;
          const [row] =
            await tx.$queryRaw`SELECT count(distinct pid)::int AS blocked FROM pg_stat_activity
        WHERE datname=current_database() AND pid<>pg_backend_pid() AND wait_event_type='Lock'
        AND query LIKE '%TrainRun%FOR UPDATE%'`;
          blocked = row.blocked;
          if (blocked >= 3) break;
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      },
      { timeout: 10000 },
    );
  }
  const responses = await (pending ?? submit());
  if (process.env.TEST_DATABASE_URL) expect(blocked).toBeGreaterThanOrEqual(3);
  const bookings = responses.map((x) => x.body);
  for (const b of bookings) await pay(b);
  await pay(bookings[0]);
  const people = bookings.flatMap((x) => x.bookingPassengers);
  expect(
    new Set(people.flatMap((p) => p.seatReservations.map((r: any) => r.seatId)))
      .size,
  ).toBe(12);
  expect(people.filter((p) => p.status === "Confirmed")).toHaveLength(12);
  expect(people.filter((p) => p.status === "Waiting")).toHaveLength(1);
  const rows = await db.seatReservation.findMany({
    where: { runId: v.run.id },
  });
  expect(rows).toHaveLength(48);
  expect(new Set(rows.map((r: any) => r.seatId + "-" + r.segment)).size).toBe(
    48,
  );
  const { seatId, runId, segment } = rows[0];
  const passengerId = people.find((p) => p.status === "Waiting").id;
  await expect(
    db.seatReservation.create({
      data: { passengerId, seatId, runId, segment },
    }),
  ).rejects.toMatchObject({ code: "P2002" });
  expect(people.filter((p) => p.status === "RAC")).toHaveLength(2);
  expect((await find()).available).toBe(0);
  const queued = bookings.find((x) =>
    x.bookingPassengers.some((p: any) => p.status === "Waiting"),
  );
  const other = bookings.find(
    (x) => x !== queued && x.bookingPassengers.length === 6,
  );
  const lookup = () =>
    agent.get("/api/pnr").query({ pnr: queued.pnr }).expect(200);
  expect((await lookup()).body.bookingPassengers.at(-1).position).toBe(1);
  await agent
    .get("/api/ticket")
    .query({ pnr: other.pnr })
    .expect("Content-Type", /pdf/)
    .expect(200);
  const result = await post("cancel", { pnr: other.pnr }).expect(200);
  expect(result.body.payments[0].refunds).toHaveLength(1);
  expect((await lookup()).body.bookingPassengers.at(-1).status).toBe(
    "Confirmed",
  );
  for (const b of bookings) await post("cancel", { pnr: b.pnr }).expect(200);
  expect((await find()).available).toBe(12);
}, 30000);
it("promotes safely when another hold expires just before cancellation", async () => {
  const first = (await order(6)).body;
  const paid = (await order(6)).body;
  const queue = (await order(1)).body;
  expect(queue.bookingPassengers[0].status).toBe("RAC");
  await pay(paid);
  await pay(queue);
  const { unlock } = await import("../backend/leases");
  await unlock(first.pnr);
  await db.booking.update({
    where: { id: first.id },
    data: { until: new Date(0) },
  });
  await post("cancel", { pnr: paid.pnr }).expect(200);
  const result = await agent
    .get("/api/pnr")
    .query({ pnr: queue.pnr })
    .expect(200);
  expect(result.body.bookingPassengers[0].status).toBe("Confirmed");
  await post("cancel", { pnr: queue.pnr }).expect(200);
  await (await import("../backend/inventory")).cleanup();
  expect((await find()).available).toBe(12);
}, 20000);
it("verifies signatures and refuses forged webhooks", async () => {
  const { valid } = await import("../backend/checkout");
  const secret = randomUUID(),
    sig = createHmac("sha256", secret).update("order|payment").digest("hex");
  expect(valid("order|payment", secret, sig)).toBe(true);
  expect(valid("other", secret, sig)).toBe(false);
  await request(app).post("/api/webhook").send({}).expect(403);
});
it("streams moving simulated positions", async () => {
  const socket = io(url, { auth: { number: "81001" } });
  try {
    const points = await new Promise<any[]>((resolve) => {
      const values: any[] = [];
      socket.on("position", (v) => {
        values.push(v);
        if (values.length === 2) resolve(values);
      });
    });
    expect(points[0].mode).toMatch(/Simulation/);
    expect(points[0].updated).not.toBe(points[1].updated);
  } finally {
    socket.disconnect();
  }
}, 12000);
it("allows administrators and invalidates logout", async () => {
  await login("admin").expect(200);
  await agent.get("/api/admin/stats").expect(200);
  await post("auth/logout").expect(200);
  await agent.get("/api/me").expect(401);
});
it("expires database holds and rejects late payment", async () => {
  await login("user").expect(200);
  const b = (await order(1)).body;
  await db.booking.update({
    where: { id: b.id },
    data: { until: new Date(0) },
  });
  await post("payments", { orderId: b.payments[0].orderId }).expect(409);
  const { cleanup } = await import("../backend/inventory");
  await cleanup();
  expect((await find()).available).toBe(12);
  const { unlock } = await import("../backend/leases");
  await unlock(b.pnr);
});
it("verifies local mail, resets once, and rejects a reused link", async () => {
  const { readFile } = await import("node:fs/promises");
  const email = randomUUID() + "@example.test",
    password = randomUUID();
  const token = async () =>
    (await readFile(".local/mail.txt", "utf8"))
      .split("\n")
      .filter((s) => s.startsWith(email))
      .at(-1)!
      .split("#")[1];
  await post("auth/register", { email, password, name: "Local Tester" }).expect(
    200,
  );
  await post("auth/logout").expect(200);
  await post("auth/login", { email, password: randomUUID() }).expect(401);
  await post("auth/login", { email, password: "short" }).expect(400);
  const blocked = await post("auth/login", {
    email,
    password,
    token: "",
  }).expect(403);
  expect(blocked.body.code).toBe("EMAIL_NOT_VERIFIED");
  expect(blocked.headers["set-cookie"]).toBeUndefined();
  await agent.get("/api/me").expect(401);
  const first = await token();
  await post("auth/resend", { email }).expect(200);
  expect(await token()).not.toBe(first);
  await post("auth/verify", { token: first }).expect(400);
  await post("auth/verify", { token: await token() }).expect(200);
  await post("auth/verify", { token: await token() }).expect(400);
  await post("auth/login", { email, password, token: "" }).expect(200);
  await post("auth/logout").expect(200);
  const signed = await post("auth/login", { email, password }).expect(200);
  expect(signed.headers["set-cookie"]).toHaveLength(2);
  expect((await agent.get("/api/me").expect(200)).body.email).toBe(email);
  await post("auth/refresh").expect(200);
  await post("auth/forgot", { email }).expect(200);
  const change = { token: await token(), password: randomUUID() };
  await post("auth/reset", change).expect(200);
  await post("auth/reset", change).expect(400);
  await post("auth/login", { email, password: change.password }).expect(200);
});
