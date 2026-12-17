import { lease, unlock } from "./leases";
import { createHmac, timingSafeEqual } from "node:crypto";
import Razorpay from "razorpay";
import PDF from "pdfkit";
import { z } from "zod";
import { api } from "./http";
import { db, env, cache, fail, id } from "./base";
import {
  reserve,
  input,
  bookingView,
  locked,
  sweep,
  release,
  departure,
} from "./inventory";
const gateway =
  env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET
    ? new Razorpay({
        key_id: env.RAZORPAY_KEY_ID,
        key_secret: env.RAZORPAY_KEY_SECRET,
      })
    : null;
const pnr = z.string().regex(/^\d{10}$/);
export function valid(data: string | Buffer, key: string, sig: string) {
  const expected = createHmac("sha256", key).update(data).digest();
  const actual = Buffer.from(sig, "hex");
  return (
    sig.length === 64 &&
    actual.length === expected.length &&
    timingSafeEqual(expected, actual)
  );
}
async function ticket(number: string, userId?: number) {
  const b = await db.booking.findFirstOrThrow({
    where: { pnr: pnr.parse(number), userId },
    include: bookingView,
  });
  const passengers = [];
  for (const p of b.bookingPassengers) {
    const position = p.waitingLists.length
      ? await db.waitingList.count({
          where: {
            id: { lte: p.waitingLists[0].id },
            passenger: {
              status: p.status,
              booking: {
                runId: b.runId,
                category: b.category,
                start: { lt: b.end },
                end: { gt: b.start },
              },
            },
          },
        })
      : null;
    passengers.push({ ...p, position });
  }
  return { ...b, bookingPassengers: passengers };
}
api("get", "payments/config", "public", async () => ({
  key: gateway ? env.RAZORPAY_KEY_ID : null,
  seconds: env.HOLD_SECONDS,
}));
api("post", "orders", "user", async (r, s, u) => {
  const v = input.parse(r.body);
  if (v.provider === "razorpay" && !gateway) fail("Test provider unavailable");
  const b = await reserve(u.id, v);
  if (v.provider === "razorpay" && b.status === "Held")
    await locked(b.runId, async (tx) => {
      const pay = await tx.payment.findFirstOrThrow({
        where: { bookingId: b.id },
      });
      if (pay.status === "Pending" && pay.orderId.startsWith("local_")) {
        const order = await gateway!.orders.create({
          amount: b.amount * 100,
          currency: "INR",
          receipt: b.pnr,
        });
        await tx.payment.update({
          where: { id: pay.id },
          data: { orderId: order.id },
        });
      }
    });
  return ticket(b.pnr, u.id);
});
async function settle(
  orderId: string,
  userId?: number,
  receipt?: string,
  failed = false,
) {
  const pay = await db.payment.findFirstOrThrow({
    where: { orderId, booking: { userId } },
    include: { booking: true },
  });
  const b = pay.booking;
  if (pay.provider === "razorpay" && !failed) {
    if (!gateway || !receipt) return fail("Missing test payment");
    const data = await gateway.payments.fetch(receipt);
    if (
      data.order_id !== orderId ||
      data.status !== "captured" ||
      Number(data.amount) !== pay.amount * 100 ||
      data.currency !== "INR"
    )
      fail("Payment not captured");
  }
  await locked(b.runId, async (tx) => {
    const current = await tx.booking.findUniqueOrThrow({ where: { id: b.id } });
    if (current.status === "Paid") return;
    if (
      current.status !== "Held" ||
      current.until.getTime() <= Date.now() ||
      !(await cache.exists(lease(b.pnr)))
    )
      fail("Hold expired", 409);
    if (failed) {
      await release(tx, current, "Failed");
      await sweep(tx, b.runId, true);
    } else {
      await tx.payment.update({
        where: { id: pay.id },
        data: { receipt: receipt || "mock_" + b.pnr, status: "Paid" },
      });
      await tx.booking.update({
        where: { id: b.id },
        data: { status: "Paid" },
      });
      await tx.notification.create({
        data: {
          userId: b.userId,
          message: "Payment received for demo PNR " + b.pnr,
        },
      });
    }
  });
  await unlock(b.pnr);
  return ticket(b.pnr, userId);
}
api("post", "payments", "user", async (r, s, u) => {
  const { orderId, receipt, signature, failed } = z
    .object({
      orderId: z.string().max(100),
      receipt: z.string().max(100).optional(),
      signature: z.string().optional(),
      failed: z.boolean().default(false),
    })
    .parse(r.body);
  const pay = await db.payment.findFirstOrThrow({
    where: { orderId, booking: { userId: u.id } },
  });
  if (
    pay.provider === "razorpay" &&
    !failed &&
    !valid(orderId + "|" + receipt, env.RAZORPAY_KEY_SECRET!, signature || "")
  )
    fail("Invalid signature", 403);
  return settle(
    orderId,
    u.id,
    pay.provider === "mock" ? undefined : receipt,
    failed,
  );
});
api("post", "webhook", "public", async (r) => {
  if (
    !env.RAZORPAY_WEBHOOK_SECRET ||
    !Buffer.isBuffer(r.body) ||
    !valid(
      r.body,
      env.RAZORPAY_WEBHOOK_SECRET,
      r.get("x-razorpay-signature") || "",
    )
  )
    fail("Invalid signature", 403);
  const event = JSON.parse(r.body.toString());
  if (event.event === "payment.captured") {
    const entity = event.payload.payment.entity;
    await settle(
      z.string().parse(entity.order_id),
      undefined,
      z.string().parse(entity.id),
    );
  }
  return { ok: true };
});
api("get", "bookings", "user", async (r, s, u) =>
  db.booking.findMany({
    where: { userId: u.id },
    include: bookingView,
    orderBy: { id: "desc" },
  }),
);
api("get", "pnr", "user", async (r, s, u) =>
  ticket(pnr.parse(r.query.pnr), u.role === "admin" ? undefined : u.id),
);
api("post", "cancel", "user", async (r, s, u) => {
  const b = await db.booking.findFirstOrThrow({
    where: {
      pnr: pnr.parse(r.body.pnr),
      userId: u.role === "admin" ? undefined : u.id,
    },
  });
  await locked(b.runId, async (tx) => {
    const current = await tx.booking.findUniqueOrThrow({
      where: { id: b.id },
      include: bookingView,
    });
    if (current.status === "Cancelled") return;
    if (current.status !== "Paid") fail("Only paid tickets can be cancelled");
    const train = current.run.train;
    if (
      departure(
        current.run.date,
        train.schedules[0].departure + train.route.routeStops[b.start].minutes,
      ) <= Date.now()
    )
      fail("Journey already started");
    await release(tx, b, "Cancelled");
    await tx.refund.create({
      data: { paymentId: current.payments[0].id, amount: b.amount },
    });
    await tx.payment.update({
      where: { id: current.payments[0].id },
      data: { status: "Refunded" },
    });
    await sweep(tx, b.runId, true);
    await tx.auditLog.create({
      data: { userId: u.id, action: "Cancelled " + b.pnr },
    });
  });
  return ticket(b.pnr);
});
api("get", "ticket", "user", async (r, s, u) => {
  const b = await ticket(pnr.parse(r.query.pnr), u.id);
  if (b.status !== "Paid") fail("Ticket unavailable");
  s.attachment("RailTrack-" + b.pnr + ".pdf");
  const pdf = new PDF({ size: "A4" });
  pdf.pipe(s);
  const t = b.run.train,
    list = t.route.routeStops;
  const departureAt = new Date(
    Date.parse(b.run.date) +
      (t.schedules[0].departure + list[b.start].minutes) * 60000,
  )
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
  pdf
    .fillColor("#124c43")
    .fontSize(25)
    .text("RailTrack   /   DEMO")
    .moveDown()
    .fontSize(16)
    .text("PNR " + b.pnr + "     " + departureAt + " IST")
    .moveDown()
    .text(t.number + "   " + t.name)
    .text(
      list[b.start].station.name +
        " to " +
        list[b.end].station.name +
        "   /   " +
        b.category,
    )
    .moveDown();
  for (const p of b.bookingPassengers) {
    const seat = p.seatReservations[0]?.seat;
    pdf
      .fontSize(12)
      .text(
        [
          p.name,
          p.age,
          p.status,
          seat?.coach.code,
          seat?.number,
          seat?.berth,
          p.position,
        ]
          .filter(Boolean)
          .join("    "),
      )
      .moveDown();
  }
  pdf
    .text("INR " + b.amount + "   |   Simulation only. Invalid for travel.")
    .end();
});
