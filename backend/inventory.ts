import { Prisma, Booking } from "@prisma/client";
import { randomInt } from "node:crypto";
import { z } from "zod";
import {
  db,
  env,
  cache,
  fail,
  day,
  trainView,
  categories,
  person,
  id,
} from "./base";
import { api } from "./http";
export type Tx = Prisma.TransactionClient;
import { hold, namespace } from "./leases";
export const input = z.object({
  runId: id,
  start: z.number().int().nonnegative(),
  end: id,
  category: z.enum(categories),
  people: z.array(person).min(1).max(6),
  key: z.string().uuid(),
  provider: z.enum(["mock", "razorpay"]),
});
export const runView = { train: { include: trainView } };
export const bookingView = {
  run: { include: runView },
  payments: { include: { refunds: true } },
  bookingPassengers: {
    orderBy: { id: "asc" as const },
    include: {
      waitingLists: true,
      seatReservations: {
        take: 1,
        include: { seat: { include: { coach: true } } },
      },
    },
  },
};
export async function locked<T>(runId: number, fn: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TrainRun" WHERE id=${runId} FOR UPDATE`;
      return fn(tx);
    },
    { timeout: 20000, maxWait: 10000 },
  );
}
const active = () => ({
  OR: [{ status: "Paid" }, { status: "Held", until: { gt: new Date() } }],
});
async function inventory(
  tx: Tx,
  runId: number,
  trainId: number,
  category: string,
  start: number,
  end: number,
  preview = false,
) {
  const seats = await tx.seat.findMany({
    where: {
      coach: { trainId, category },
      seatReservations: {
        none: {
          runId,
          segment: { gte: start, lt: end },
          // Search can hide expired holds. Allocations must respect every row
          // until the sweep actually deletes it under the train-run lock.
          ...(preview ? { passenger: { booking: active() } } : {}),
        },
      },
    },
    orderBy: { id: "asc" },
  });
  const rac = await tx.bookingPassenger.count({
    where: {
      status: "RAC",
      booking: {
        runId,
        category,
        start: { lt: end },
        end: { gt: start },
        ...active(),
      },
    },
  });
  return { seats, rac };
}
const state = (n: number, rac: number) =>
  n ? "Confirmed" : rac < 2 ? "RAC" : "Waiting";
async function assign(
  tx: Tx,
  b: Booking,
  p: { id: number; preference: string },
  trainId: number,
  previous = "",
) {
  const { seats, rac } = await inventory(
    tx,
    b.runId,
    trainId,
    b.category,
    b.start,
    b.end,
  );
  const status = state(seats.length, rac);
  if (previous === status || (previous === "RAC" && !seats.length)) return;
  await tx.bookingPassenger.update({ where: { id: p.id }, data: { status } });
  if (seats.length) {
    const seat = seats.find((s) => s.berth === p.preference) || seats[0];
    await tx.seatReservation.createMany({
      data: Array.from({ length: b.end - b.start }, (_, i) => ({
        passengerId: p.id,
        runId: b.runId,
        seatId: seat.id,
        segment: b.start + i,
      })),
    });
    await tx.waitingList.deleteMany({ where: { passengerId: p.id } });
  } else if (!previous)
    await tx.waitingList.create({ data: { passengerId: p.id } });
  if (previous && b.status === "Paid")
    await tx.notification.create({
      data: { userId: b.userId, message: b.pnr + " • Promoted to " + status },
    });
}
export async function release(tx: Tx, b: Booking, status: string) {
  await tx.seatReservation.deleteMany({
    where: { passenger: { bookingId: b.id } },
  });
  await tx.waitingList.deleteMany({
    where: { passenger: { bookingId: b.id } },
  });
  await tx.bookingPassenger.updateMany({
    where: { bookingId: b.id },
    data: { status },
  });
  await tx.booking.update({ where: { id: b.id }, data: { status } });
  await tx.payment.updateMany({
    where: { bookingId: b.id, status: "Pending" },
    data: { status: status === "Failed" ? "Failed" : "Expired" },
  });
}
async function advance(tx: Tx, runId: number) {
  const queue = await tx.waitingList.findMany({
    where: { passenger: { booking: { runId, ...active() } } },
    include: {
      passenger: { include: { booking: { include: { run: true } } } },
    },
    orderBy: { id: "asc" },
  });
  queue.sort(
    (a, b) =>
      Number(b.passenger.status === "RAC") -
      Number(a.passenger.status === "RAC"),
  );
  for (const { passenger: p } of queue)
    await assign(tx, p.booking, p, p.booking.run.trainId, p.status);
}
export async function sweep(tx: Tx, runId: number, released = false) {
  const expired = await tx.booking.findMany({
    where: { runId, status: "Held", until: { lte: new Date() } },
  });
  for (const b of expired) await release(tx, b, "Expired");
  if (expired.length || released) await advance(tx, runId);
}
export async function cleanup() {
  const expired = await db.booking.findMany({
    where: { status: "Held", until: { lte: new Date() } },
    distinct: ["runId"],
    take: 50,
  });
  for (const b of expired) await locked(b.runId, (tx) => sweep(tx, b.runId));
}
export const runs = (date: string) =>
  db.trainRun.findMany({
    where: { date, train: { active: true } },
    include: runView,
  });
const operating = (r: Awaited<ReturnType<typeof runs>>[number]) =>
  r.train.schedules[0]?.days.includes(String(new Date(r.date).getUTCDay()));
export function departure(date: string, m: number) {
  return new Date(date + "T00:00:00+05:30").getTime() + 60000 * m;
}
api("get", "stations", "public", async () => {
  const key = namespace + "stations:v1",
    cached = await cache.get(key);
  if (cached) return JSON.parse(cached);
  const data = await db.station.findMany({ orderBy: { name: "asc" } });
  await cache.setEx(key, 120, JSON.stringify(data));
  return data;
});
api("get", "search", "public", async (r) => {
  const { from, to, date, q, category } = z
    .object({
      from: id,
      to: id,
      date: z.iso.date(),
      q: z.string().max(60).default(""),
      category: z.enum(categories),
    })
    .parse(r.query);
  const results = [];
  const previous = new Date(Date.parse(date) - 86400000)
    .toISOString()
    .slice(0, 10);
  for (const run of [...(await runs(date)), ...(await runs(previous))]) {
    const t = run.train,
      list = t.route.routeStops,
      start = list.findIndex((s) => s.stationId === from),
      end = list.findIndex((s) => s.stationId === to);
    if (
      start < 0 ||
      end <= start ||
      !operating(run) ||
      !(t.number + " " + t.name).toLowerCase().includes(q.toLowerCase())
    )
      continue;
    const originMinutes = t.schedules[0].departure + list[start].minutes;
    if (originMinutes >= 1440 !== (run.date === previous)) continue;
    const depart = originMinutes % 1440;
    if (departure(date, depart) <= Date.now()) continue;
    const coach = await db.coach.findFirst({
      where: { trainId: t.id, category },
    });
    if (!coach) continue;
    const { seats, rac } = await inventory(
      db,
      run.id,
      t.id,
      category,
      start,
      end,
      true,
    );
    results.push({
      run,
      start,
      end,
      category,
      depart,
      duration: list[end].minutes - list[start].minutes,
      fare: coach.fare * (end - start),
      available: seats.length,
      status: state(seats.length, rac),
      berths: seats.map((s) => s.berth),
    });
  }
  return results.sort((a, b) => a.depart - b.depart);
});
export async function reserve(userId: number, v: z.infer<typeof input>) {
  return locked(v.runId, async (tx) => {
    await sweep(tx, v.runId);
    const old = await tx.booking.findUnique({
      where: { userId_key: { userId, key: v.key } },
      include: {
        bookingPassengers: { orderBy: { id: "asc" } },
        payments: true,
      },
    });
    if (old) {
      if (
        old.runId !== v.runId ||
        old.category !== v.category ||
        old.start !== v.start ||
        old.end !== v.end ||
        old.payments[0]?.provider !== v.provider ||
        JSON.stringify(
          old.bookingPassengers.map(({ name, age, preference }) => ({
            name,
            age,
            preference,
          })),
        ) !== JSON.stringify(v.people)
      )
        fail("Key already used", 409);
      return old;
    }
    const run = await tx.trainRun.findUniqueOrThrow({
      where: { id: v.runId },
      include: runView,
    });
    const list = run.train.route.routeStops;
    if (
      !run.train.active ||
      !operating(run) ||
      v.start >= v.end ||
      !list[v.end] ||
      departure(
        run.date,
        run.train.schedules[0].departure + list[v.start].minutes,
      ) <= Date.now()
    )
      fail("Unavailable journey");
    const coach = await tx.coach.findFirstOrThrow({
      where: { trainId: run.trainId, category: v.category },
    });
    const amount = (v.end - v.start) * coach.fare * v.people.length,
      pnr = String(randomInt(1000000000, 10000000000));
    const b = await tx.booking.create({
      data: {
        userId,
        runId: run.id,
        start: v.start,
        end: v.end,
        category: v.category,
        key: v.key,
        amount,
        pnr,
        status: "Held",
        until: new Date(Date.now() + env.HOLD_SECONDS * 1000),
      },
    });
    for (const person of v.people) {
      const p = await tx.bookingPassenger.create({
        data: { bookingId: b.id, ...person, status: "Allocating" },
      });
      await assign(tx, b, p, run.trainId);
    }
    await tx.payment.create({
      data: {
        bookingId: b.id,
        amount,
        provider: v.provider,
        status: "Pending",
        orderId: "local_" + pnr,
      },
    });
    const seats = await tx.seatReservation.findMany({
      where: { passenger: { bookingId: b.id } },
    });
    await hold(pnr, b.until, seats);
    return b;
  });
}
