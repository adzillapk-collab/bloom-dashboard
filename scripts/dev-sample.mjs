// npm run dev:sample: the tool on made-up clients. .env.sample points it at .pglite-sample, so the real data isn't opened.
import { spawn } from "node:child_process";
process.loadEnvFile(".env.sample");
if (process.env.DATABASE_URL || !process.env.PGLITE_DIR?.endsWith(".pglite-sample")) throw new Error("Not the sample database, stopping.");
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "localhost"], { stdio: "inherit" }).on("exit", (code) => process.exit(code ?? 0));
