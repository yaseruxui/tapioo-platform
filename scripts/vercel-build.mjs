// Builds a single Vercel deployment (Build Output API v3):
//   - the dashboard SPA (apps/app) as static files
//   - the API (apps/api) bundled into one Node function served at /api/*
import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const out = ".vercel/output";
rmSync(out, { recursive: true, force: true });

execSync("pnpm --filter @tapioo/shared build", { stdio: "inherit" });
execSync("pnpm --filter @tapioo/app build", { stdio: "inherit" });
mkdirSync(`${out}/static`, { recursive: true });
cpSync("apps/app/dist", `${out}/static`, { recursive: true });

const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ["apps/api/src/vercel/handler.ts"],
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  outfile: `${fn}/index.mjs`,
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: "info",
});
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, regions: ["fra1"] }, null, 2),
);

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      // Scheduled alerts run once a day at 06:00 UTC (08:00 Cairo). Vercel sends CRON_SECRET as a bearer token.
      crons: [{ path: "/api/cron/alerts", schedule: "0 6 * * *" }],
      routes: [
        { src: "/api/(.*)", dest: "/api" },
        { src: "/t/(.*)", dest: "/api" },
        { src: "/assets/(.*)", headers: { "cache-control": "public, max-age=31536000, immutable" }, continue: true },
        { handle: "filesystem" },
        { src: "/(.*)", dest: "/index.html" },
      ],
    },
    null,
    2,
  ),
);
console.log("Vercel output ready in", out);
