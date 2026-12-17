import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readFile } from "node:fs/promises";
export async function local(port = 55439, memory = false) {
  const db = await PGlite.create(memory ? "memory://" : ".local/data");
  if (
    !(await db.query("select to_regclass('public.\"Station\"') as name"))
      .rows[0].name
  )
    await db.exec(
      await readFile(
        "backend/prisma/migrations/001_init/migration.sql",
        "utf8",
      ),
    );
  const server = new PGLiteSocketServer({
    db,
    port,
    host: "127.0.0.1",
    maxConnections: 1,
  });
  await server.start();
  return async () => {
    await server.stop();
    await db.close();
  };
}
if (process.argv[1]?.endsWith("localdb.mjs")) await local();
