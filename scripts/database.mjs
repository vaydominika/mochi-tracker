import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertLocalDevelopmentDatabase, loadLocalEnvironment, workspaceRoot } from "./environment.mjs";

loadLocalEnvironment();
assertLocalDevelopmentDatabase(process.env.DATABASE_URL);
const cli = fileURLToPath(new URL("../node_modules/prisma/build/index.js", import.meta.url));
const result = spawnSync(process.execPath, [cli, "migrate", "deploy"], { cwd: workspaceRoot, stdio: "inherit" });
process.exit(result.status ?? 1);
