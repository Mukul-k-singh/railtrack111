import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { createClient } from "redis";
import { z } from "zod";
export const env = z
  .object({
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    JWT_SECRET: z.string().min(32),
    ORIGIN: z.string().url(),
    HOLD_SECONDS: z.coerce.number().int().min(10).max(1800),
    RAZORPAY_KEY_ID: z.string().startsWith("rzp_test_").optional(),
    RAZORPAY_KEY_SECRET: z.string().min(8).optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(8).optional(),
    TRACK_URL: z.string().startsWith("https://").optional(),
    TRACK_TOKEN: z.string().optional(),
  })
  .parse(process.env);
export const db = new PrismaClient(),
  cache = createClient({ url: env.REDIS_URL, disableOfflineQueue: true }).on(
    "error",
    () => console.error("Redis disconnected"),
  );
export function fail(message: string, status = 400): never {
  throw Object.assign(new Error(message), { status });
}
export const day = (d = 0) =>
  new Date(Date.now() + 19800000 + d * 86400000).toISOString().slice(0, 10);
export const categories = [
  "Sleeper",
  "3AC",
  "2AC",
  "1AC",
  "Chair Car",
] as const;
export const stops = {
  routeStops: {
    orderBy: { position: "asc" as const },
    include: { station: true },
  },
};
export const trainView = {
  schedules: true,
  route: { include: { routeStops: stops.routeStops } },
};
export const id = z.coerce.number().int().positive();
export const person = z.object({
  name: z.string().trim().min(2).max(60),
  age: id.max(120),
  preference: z.enum(["Any", "Upper", "Lower", "Window", "Aisle"]),
});
