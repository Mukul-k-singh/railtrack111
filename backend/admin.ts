import { namespace } from "./leases";
import { api } from "./http";
import { db, id, categories, day, cache, fail } from "./base";
import { z } from "zod";
const label = z.string().trim().min(1).max(80),
  code = z.string().regex(/^[A-Z0-9]{1,8}$/);
const schemas = {
  station: z.object({
    name: label,
    code,
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
  }),
  route: z.object({ name: label }),
  routeStop: z.object({
    routeId: id,
    stationId: id,
    position: z.coerce.number().int().min(0),
    minutes: z.coerce.number().int().min(0).max(1439),
  }),
  train: z.object({
    name: label,
    number: z.string().regex(/^\d{5}$/),
    routeId: id,
    active: z.boolean(),
  }),
  schedule: z.object({
    trainId: id,
    departure: z.coerce.number().int().min(0).max(1439),
    days: z.string().regex(/^[0-6]{1,7}$/),
  }),
  coach: z.object({
    trainId: id,
    code,
    category: z.enum(categories),
    fare: id.max(10000),
  }),
  seat: z.object({
    coachId: id,
    number: id.max(200),
    berth: z.enum(["Upper", "Lower", "Window", "Aisle"]),
  }),
  trainRun: z.object({ delay: z.coerce.number().int().min(0).max(600) }),
  user: z.object({ disabled: z.boolean(), role: z.enum(["admin", "user"]) }),
};
const table = z.enum(["auditLog", "booking", ...Object.keys(schemas)]);
api("get", "admin/stats", "admin", async () => {
  const [users, trains, bookings, cancelled, total, groups, revenue] =
    await Promise.all([
      db.user.count(),
      db.train.count({ where: { active: true } }),
      db.booking.count(),
      db.booking.count({ where: { status: "Cancelled" } }),
      db.payment.aggregate({
        where: { status: "Paid" },
        _sum: { amount: true },
      }),
      db.bookingPassenger.groupBy({
        by: ["status"],
        where: { booking: { status: "Paid" } },
        _count: true,
      }),
      db.booking.groupBy({
        by: ["category"],
        where: { status: "Paid" },
        _sum: { amount: true },
      }),
    ]);
  return {
    users,
    trains,
    bookings,
    cancelled,
    total: total._sum.amount || 0,
    groups,
    revenue,
  };
});
api("get", "admin/list", "admin", async (r) => {
  const { model, page, q, filter } = z
    .object({
      model: table,
      page: id,
      q: z.string().max(80),
      filter: z.string().max(40),
    })
    .parse(r.query);
  const keys: Record<string, string[]> = {
    station: ["name", "code"],
    train: ["name", "number"],
    route: ["name"],
    coach: ["category", "code"],
    user: ["email", "name", "role"],
    booking: ["status", "pnr", "category"],
    seat: ["berth"],
    auditLog: ["action"],
    trainRun: ["date"],
    schedule: ["days"],
  };
  const where: any = q
    ? {
        OR: [
          ...(keys[model] || []).map((k) => ({
            [k]: { contains: q, mode: "insensitive" },
          })),
          ...(Number.isInteger(+q) && +q < 2147483647 ? [{ id: +q }] : []),
        ],
      }
    : {};
  if (filter && model === "booking") where.status = filter;
  if (filter && model === "user") where.role = filter;
  if (filter && model === "trainRun") where.trainId = id.parse(filter);
  const repo = (db as any)[model];
  const rows = await repo.findMany({
    where,
    orderBy: {
      id: model === "booking" || model === "auditLog" ? "desc" : "asc",
    },
    take: 10,
    skip: (page - 1) * 10,
    ...(model === "user"
      ? {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            disabled: true,
          },
        }
      : {}),
  });
  return { rows, count: await repo.count({ where }) };
});
api("post", "admin/save", "admin", async (r, s, u) => {
  const { model, rowId, data, remove } = z
    .object({
      model: table,
      rowId: id.optional(),
      data: z.unknown(),
      remove: z.boolean().default(false),
    })
    .parse(r.body);
  if (!Object.hasOwn(schemas, model)) fail("Read only");
  const values: any = schemas[model as keyof typeof schemas].parse(data);
  if (
    (["user", "trainRun"].includes(model) && (!rowId || remove)) ||
    (model === "user" && rowId === u.id)
  )
    fail("Protected record");
  await db.$transaction(async (tx) => {
    const repo = (tx as any)[model],
      where = { id: rowId };
    const prev = rowId ? await repo.findUniqueOrThrow({ where }) : null;
    if (prev)
      for (const k of ["routeId", "trainId", "coachId"])
        if (k in values && prev[k] !== values[k]) fail("Parent cannot change");
    if (
      model === "routeStop" ||
      model === "schedule" ||
      model === "seat" ||
      (model === "coach" &&
        (remove || (prev && prev.category !== values.category)))
    ) {
      const train =
        model === "routeStop"
          ? { routeId: values.routeId }
          : model === "seat"
            ? { coachs: { some: { id: values.coachId } } }
            : { id: values.trainId };
      if (await tx.booking.count({ where: { run: { train } } }))
        fail(
          "Service has booking history. Create a new service for structural changes.",
        );
    }
    if (model === "user")
      Object.assign(values, { version: { increment: 1 }, refresh: null });
    if (model === "coach")
      await tx.coach.updateMany({
        where: { trainId: values.trainId, category: values.category },
        data: { fare: values.fare },
      });
    if (model === "train" && values.active) {
      const stops = await tx.routeStop.findMany({
        where: { routeId: values.routeId },
        orderBy: { position: "asc" },
      });
      if (
        stops.length < 2 ||
        stops.some(
          (x, i) =>
            x.position !== i ||
            (i === 0 ? x.minutes !== 0 : x.minutes <= stops[i - 1].minutes),
        )
      )
        fail("Add consecutive stops starting at position and minute zero");
    }
    if (
      model === "routeStop" &&
      (await tx.train.count({
        where: { routeId: values.routeId, active: true },
      }))
    )
      fail("Deactivate trains before editing stops");
    if (remove && model === "train") {
      if (await tx.booking.count({ where: { run: { trainId: rowId } } }))
        fail("Deactivate this service instead");
      await tx.trainLocation.deleteMany({ where: { run: { trainId: rowId } } });
      await tx.trainRun.deleteMany({ where: { trainId: rowId } });
    }
    const record =
      remove && rowId
        ? await repo.delete({ where })
        : rowId
          ? await repo.update({ where, data: values })
          : await repo.create({ data: values });
    if (model === "train" && !remove)
      await tx.trainRun.createMany({
        data: Array.from({ length: 61 }, (_, i) => ({
          trainId: record.id,
          date: day(i),
          delay: 0,
        })),
        skipDuplicates: true,
      });
    await tx.auditLog.create({
      data: {
        userId: u.id,
        action: [
          remove ? "Removed" : rowId ? "Updated" : "Added",
          model,
          record.id,
        ].join(" "),
      },
    });
  });
  if (model === "station") await cache.del(namespace + "stations:v1");
  return { ok: true };
});
