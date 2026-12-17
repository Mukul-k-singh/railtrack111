import express, { Request, Response } from "express";
import helmet from "helmet";
import cors from "cors";
import cookies from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { User } from "@prisma/client";
import { env, db, fail } from "./base";
export const app = express(),
  paths: Record<string, any> = {};
app.use(
  helmet(),
  cors({ origin: env.ORIGIN, credentials: true }),
  cookies(),
  rateLimit({ limit: 300, windowMs: 60000 }),
  (req, res, next) => {
    res.on("finish", () =>
      console.log(
        JSON.stringify({
          time: new Date(),
          method: req.method,
          path: req.route?.path,
          status: res.statusCode,
        }),
      ),
    );
    if (
      req.method === "POST" &&
      req.path != "/api/webhook" &&
      (req.headers.origin !== env.ORIGIN || req.get("X-RailTrack") !== "1")
    )
      return res.sendStatus(403);
    next();
  },
);
app.use("/api/webhook", express.raw({ type: "application/json" }));
app.use(express.json({ limit: "48kb" }));
app.use("/api/auth", rateLimit({ windowMs: 60000, limit: 35 }));
export async function identify(token: string, type = "access") {
  try {
    const p = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
    }) as jwt.JwtPayload;
    if (p.type === type)
      return await db.user.findFirst({
        where: {
          id: Number(p.sub),
          version: p.version,
          disabled: false,
          verified: true,
        },
      });
  } catch {}
  return null;
}
type Handler = (req: Request, res: Response, user: User) => Promise<unknown>;
export function api(
  method: "get" | "post",
  path: string,
  role: "public" | "user" | "admin",
  handler: Handler,
) {
  const url = "/api/" + path;
  paths[url] ??= {};
  paths[url][method] = {
    summary: path.split("/").join(" ") + " (" + role + ")",
    tags: [path.split("/")[0]],
    responses: {
      200: { description: "Success" },
      400: { description: "Invalid input" },
      401: { description: "Sign in required" },
    },
  };
  app[method](url, async (req, res) => {
    const user = role === "public" ? null : await identify(req.cookies.access);
    if (role !== "public" && !user) fail("Please sign in", 401);
    if (role === "admin" && user?.role !== "admin")
      fail("Administrator access required", 403);
    const result = await handler(req, res, user!);
    if (!res.headersSent && result !== undefined) res.json(result);
  });
}
