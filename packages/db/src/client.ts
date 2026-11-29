import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/client/client";

const globalDatabase = globalThis as typeof globalThis & { mochiDatabase?: PrismaClient };

export function getDatabase(): PrismaClient {
  if (globalDatabase.mochiDatabase) {
    return globalDatabase.mochiDatabase;
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required on the server.");
  }
  const adapter = new PrismaPg({ connectionString, connectionTimeoutMillis: 3000, max: 5 });
  const database = new PrismaClient({ adapter, log: [] });
  globalDatabase.mochiDatabase = database;
  return database;
}
