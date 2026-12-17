import { createHash, randomBytes } from "node:crypto";
import { mkdir, appendFile } from "node:fs/promises";
import { Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { User } from "@prisma/client";
import { z } from "zod";
import { api, identify } from "./http";
import { db, env, fail, person, id } from "./base";
const email = z.string().trim().email().max(200).toLowerCase(),
  password = z
    .string()
    .min(10)
    .max(72)
    .refine((p) => Buffer.byteLength(p) <= 72),
  name = person.shape.name;
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const profile = ({ id, email, name, role }: User) => ({
  id,
  email,
  name,
  role,
});
async function send(user: User, type: "verify" | "reset") {
  const token = randomBytes(32).toString("hex");
  await db.user.update({
    where: { id: user.id },
    data: {
      token: digest(type + token),
      expires: new Date(Date.now() + 1800000),
    },
  });
  await mkdir(".local", { recursive: true });
  await appendFile(
    ".local/mail.txt",
    user.email + " " + env.ORIGIN + "/" + type + "#" + token + "\n",
    { mode: 0o600 },
  );
}
const options = {
  httpOnly: true,
  secure: env.ORIGIN.startsWith("https:"),
  sameSite: "strict" as const,
  path: "/api",
};
async function issue(res: Response, user: User, old?: string) {
  const sign = (type: string, expiresIn: number) =>
    jwt.sign({ type, version: user.version }, env.JWT_SECRET, {
      subject: String(user.id),
      jwtid: randomBytes(16).toString("hex"),
      expiresIn,
    });
  const refresh = sign("refresh", 604800);
  const { count } = await db.user.updateMany({
    where: {
      id: user.id,
      disabled: false,
      version: user.version,
      refresh: old,
    },
    data: { refresh: digest(refresh) },
  });
  if (!count) fail("Session ended", 401);
  res
    .cookie("access", sign("access", 900), { ...options, maxAge: 900000 })
    .cookie("refresh", refresh, { ...options, maxAge: 604800000 });
  return profile(user);
}
api("post", "auth/register", "public", async (r) => {
  const input = z.object({ name, email, password }).parse(r.body);
  await send(
    await db.user.create({
      data: {
        ...input,
        password: await bcrypt.hash(input.password, 12),
        role: "user",
        verified: false,
        disabled: false,
        version: 0,
      },
    }),
    "verify",
  );
  return { ok: true };
});
api("post", "auth/login", "public", async (r, s) => {
  const input = z.object({ email, password }).parse(r.body);
  const u = await db.user.findUnique({ where: { email: input.email } });
  if (!u || u.disabled || !(await bcrypt.compare(input.password, u.password)))
    return fail("Incorrect credentials", 401);
  if (!u.verified) {
    s.status(403).json({
      code: "EMAIL_NOT_VERIFIED",
      error: "Verify your email before signing in.",
    });
    return;
  }
  return issue(s, u);
});
api("post", "auth/resend", "public", async (r) => {
  const address = email.parse(r.body?.email);
  const user = await db.user.findUnique({ where: { email: address } });
  if (user && !user.verified && !user.disabled) await send(user, "verify");
  return { ok: true };
});
api("post", "auth/forgot", "public", async (r) => {
  const u = await db.user.findUnique({
    where: { email: email.parse(r.body.email) },
  });
  if (u) await send(u, u.verified ? "reset" : "verify");
  return { ok: true };
});
for (const type of ["verify", "reset"])
  api("post", "auth/" + type, "public", async (r) => {
    const token = digest(type + z.string().length(64).parse(r.body.token));
    const result = await db.user.updateMany({
      where: { token, expires: { gt: new Date() } },
      data: {
        verified: true,
        token: null,
        expires: null,
        refresh: null,
        version: { increment: 1 },
        ...(type === "reset"
          ? { password: await bcrypt.hash(password.parse(r.body.password), 12) }
          : {}),
      },
    });
    if (!result.count) fail("Invalid or expired link");
    return { ok: true };
  });
api("post", "auth/refresh", "public", async (r, s) => {
  const u = await identify(r.cookies.refresh, "refresh");
  return u
    ? issue(s, u, digest(r.cookies.refresh))
    : fail("Sign in again", 401);
});
api("post", "auth/logout", "public", async (r, s) => {
  const u =
    (await identify(r.cookies.access)) ||
    (await identify(r.cookies.refresh, "refresh"));
  if (u)
    await db.user.update({
      where: { id: u.id },
      data: { refresh: null, version: { increment: 1 } },
    });
  s.clearCookie("access", options).clearCookie("refresh", options);
  return { ok: true };
});
api("get", "me", "user", async (r, s, u) => ({
  ...profile(u),
  passengers: await db.passenger.findMany({ where: { userId: u.id } }),
  notifications: await db.notification.findMany({
    where: { userId: u.id },
    orderBy: { id: "desc" },
    take: 10,
  }),
}));
api("post", "me", "user", async (r, s, u) =>
  profile(
    await db.user.update({
      where: { id: u.id },
      data: { name: name.parse(r.body.name) },
    }),
  ),
);
api("post", "passengers", "user", async (r, s, u) =>
  r.body.remove
    ? db.passenger.deleteMany({
        where: { id: id.parse(r.body.remove), userId: u.id },
      })
    : db.passenger.create({ data: { userId: u.id, ...person.parse(r.body) } }),
);
