import { Server } from "socket.io";
import { z } from "zod";
import { api } from "./http";
import { cache, env, db, day, fail, trainView } from "./base";
const number = z.string().regex(/^\d{5}$/);
const schema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  index: z.number().int().min(0),
  fraction: z.number().min(0).max(1),
  delay: z.number().int(),
  actual: z.iso.datetime().nullable(),
  expected: z.iso.datetime().nullable(),
  updated: z.iso.datetime(),
  reported: z.boolean(),
});
async function provider(n: string) {
  if (!env.TRACK_URL || !env.TRACK_TOKEN) return;
  const key = "railtrack:position:" + n;
  const saved = await cache.get(key);
  if (saved) return saved === "-" ? null : schema.parse(JSON.parse(saved));
  const url = new URL(env.TRACK_URL);
  url.searchParams.set("number", n);
  for (let attempt = 0; attempt < 2; attempt++) {
    const rate = "railtrack:provider:" + Math.floor(Date.now() / 60000);
    if ((await cache.incr(rate)) > 30) break;
    await cache.expire(rate, 65);
    try {
      const response = await fetch(url, {
        headers: { Authorization: "Bearer " + env.TRACK_TOKEN },
        signal: AbortSignal.timeout(2200),
        redirect: "error",
      });
      if (response.ok) {
        const data = schema.parse(await response.json());
        await cache.setEx(key, 15, JSON.stringify(data));
        return data;
      }
    } catch {}
  }
  await cache.setEx(key, 30, "-");
}
export async function track(n: string) {
  const run = await db.trainRun.findFirstOrThrow({
    where: { date: day(), train: { number: number.parse(n), active: true } },
    include: { train: { include: trainView } },
  });
  const route = run.train.route.routeStops.map((s) => s.station);
  if (route.length < 2) return fail("Route unavailable");
  const remote = await provider(n);
  let point,
    mode = "Simulation · accelerated";
  if (remote && remote.index < route.length) {
    point = remote;
    mode = remote.reported ? "Provider · reported" : "Provider · estimated";
  } else {
    const now = Date.now(),
      seconds = (now / 1000 + run.id * 37) % ((route.length - 1) * 90 + 8);
    const index = Math.floor(seconds / 90),
      elapsed = seconds % 90,
      fraction = Math.max(0, (elapsed - 8) / 82);
    const a = route[index],
      b = route[index + 1] || a,
      delay = run.delay + (index % 3) * 2;
    point = {
      lat: a.lat + (b.lat - a.lat) * fraction,
      lng: a.lng + (b.lng - a.lng) * fraction,
      index,
      fraction,
      delay,
      actual: new Date(now - elapsed * 1000).toISOString(),
      expected:
        b === a ? null : new Date(now + (90 - elapsed) * 1000).toISOString(),
      updated: new Date(now).toISOString(),
    };
  }
  const { lat, lng, index, fraction } = point;
  await db.trainLocation.upsert({
    where: { runId: run.id },
    create: { runId: run.id, lat, lng, updated: new Date(point.updated) },
    update: { lat, lng, updated: new Date(point.updated) },
  });
  return {
    ...point,
    mode,
    route,
    name: run.train.name,
    number: n,
    progress: Math.min(
      100,
      Math.round(((index + fraction) / (route.length - 1)) * 100),
    ),
  };
}
api("get", "track", "public", async (r) => track(number.parse(r.query.number)));
export function stream(io: Server) {
  io.on("connection", (socket) => {
    const n = socket.handshake.auth.number;
    if (!number.safeParse(n).success) return socket.disconnect();
    socket.join("track:" + n);
  });
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const room of io.sockets.adapter.rooms.keys())
        if (room.startsWith("track:")) {
          try {
            io.to(room).emit("position", await track(room.slice(6)));
          } catch {
            io.to(room).emit("unavailable");
          }
        }
    } finally {
      busy = false;
    }
  }, 3000);
  return () => clearInterval(timer);
}
