import { defineConfig } from "prisma/config";
import { loadLocalEnvironment } from "./scripts/environment.mjs";

loadLocalEnvironment();

export default defineConfig({
  schema: "packages/db/prisma/schema.prisma",
  migrations: { path: "packages/db/prisma/migrations" },
  datasource: process.env.DATABASE_URL ? { url: process.env.DATABASE_URL } : {},
});
