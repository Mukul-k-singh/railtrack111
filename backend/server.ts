import "./auth";
import "./checkout";
import "./admin";
import { stream } from "./tracking";
import { app } from "./http";
import { document } from "./openapi";
import { cache, env } from "./base";
import swagger from "swagger-ui-express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler } from "express";
import { cleanup } from "./inventory";
export const spec = document();
app.get("/openapi.json", (r, s) => s.json(spec));
app.use("/docs", swagger.serve, swagger.setup(spec));
const errors: ErrorRequestHandler = (e, r, s, next) => {
  if (s.headersSent) return next(e);
  if (e instanceof ZodError)
    return s.status(400).json({
      error: e.issues.map((i) => i.path.join(".") + " " + i.message).join(", "),
    });
  if (e instanceof Prisma.PrismaClientKnownRequestError)
    return s.status(e.code === "P2025" ? 404 : 409).json({
      error:
        e.code === "P2025"
          ? "No matching record"
          : "Duplicate or linked record",
    });
  const status = e.status >= 400 && e.status < 500 ? e.status : 500;
  if (status === 500)
    console.error(JSON.stringify({ error: e.name, route: r.route?.path }));
  s.status(status).json({
    error: status === 500 ? "Service unavailable" : e.message,
  });
};
app.use(errors);
export async function start(port = 4000) {
  await cache.connect();
  const server = createServer(app),
    io = new Server(server, {
      cors: { origin: env.ORIGIN },
      allowRequest: (req, cb) =>
        cb(null, !req.headers.origin || req.headers.origin === env.ORIGIN),
    });
  const stop = stream(io);
  const timer = setInterval(
    () => cleanup().catch(() => console.error("Expiry cleanup failed")),
    10000,
  );
  await new Promise<void>((resolve) =>
    server.listen(port, process.env.API_HOST || "127.0.0.1", resolve),
  );
  return {
    server,
    close: async () => {
      stop();
      clearInterval(timer);
      await io.close();
      await cache.quit();
    },
  };
}
if (!process.env.VITEST && process.env.LOCAL_DEMO === "1") {
  if (
    !env.DATABASE_URL.startsWith(
      "postgresql://postgres@127.0.0.1:55439/postgres?connection_limit=1",
    )
  )
    throw Error("Check local demo URL");
  const modulePath = "./localdb.mjs";
  await (await import(modulePath)).local();
  await import("./seed");
}
if (!process.env.VITEST)
  start(Number(process.env.API_PORT || 4000)).then(() =>
    console.log("RailTrack API listening"),
  );
