import { loadLocalEnvironment } from "./environment.mjs";
import { getDatabase } from "../packages/db/src/client";

loadLocalEnvironment();
const database = getDatabase();
try {
  const rows = await database.$queryRaw<Array<{ result: number }>>`SELECT 1::int AS result`;
  if (rows[0]?.result !== 1) {
    throw new Error("Unexpected database check result.");
  }
  console.log("PostgreSQL query succeeded through Prisma.");
} catch {
  console.error("Database check failed. Verify the local database is running and migrations are applied.");
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
