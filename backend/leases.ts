import { createHash } from "node:crypto";
import { cache, env, fail } from "./base";
export const namespace =
  "railtrack:" +
  createHash("sha256").update(env.DATABASE_URL).digest("hex").slice(0, 12) +
  ":";
export const lease = (pnr: string) => namespace + "hold:" + pnr;
type Segment = { seatId: number; runId: number; segment: number };
export async function hold(pnr: string, until: Date, seats: Segment[]) {
  const keys = seats.map(
    (s) => namespace + "seat:" + s.runId + ":" + s.seatId + ":" + s.segment,
  );
  const ttl = until.getTime() - Date.now();
  if (ttl < 1) fail("Hold already expired", 409);
  const ok = await cache.eval(
    `
for i,k in ipairs(KEYS) do
  if redis.call('EXISTS',k)==1 then return 0 end
end
redis.call('PSETEX',KEYS[1],ARGV[1],ARGV[2])
for i=2,#KEYS do redis.call('PSETEX',KEYS[i],ARGV[1],KEYS[1]) end
return 1`,
    {
      keys: [lease(pnr), ...keys],
      arguments: [String(ttl), JSON.stringify(keys)],
    },
  );
  if (!ok) fail("Inventory changing. Please retry.", 409);
}
export async function unlock(pnr: string) {
  await cache.eval(
    `
local raw=redis.call('GET',KEYS[1])
if raw then
for _,k in ipairs(cjson.decode(raw)) do
if redis.call('GET',k)==KEYS[1] then redis.call('DEL',k) end
end
redis.call('DEL',KEYS[1])
end
return 1`,
    { keys: [lease(pnr)], arguments: [] },
  );
}
