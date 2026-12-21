import { cpSync, lstatSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { planRoute, routeRecordExists, savePendingRoute } from "./routes.mjs";

const USAGE =
  "Usage: npm run --silent factory:station -- NAME TASK [--failures N] [--risk high]\nExample: npm run --silent factory:station -- p03-thread execute";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}

const name = args[0];
const task = args[1];
if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(name ?? "")) {
  throw new Error(USAGE);
}
if (!task || !task.trim() || task.startsWith("-") || /[\0\r\n]/.test(task)) {
  throw new Error(USAGE);
}

const options = {};
for (let i = 2; i < args.length; i += 2) {
  const flag = args[i];
  const value = args[i + 1];
  if (
    flag === "--failures" &&
    options.failures === undefined &&
    /^\d+$/.test(value ?? "") &&
    Number.isSafeInteger(Number(value))
  ) {
    options.failures = Number(value);
  } else if (flag === "--risk" && options.risk === undefined && value === "high") {
    options.risk = value;
  } else {
    throw new Error(USAGE);
  }
}

const plan = planRoute(task, options);
if (routeRecordExists(plan.ticket)) {
  throw new Error(`Route ticket already exists: ${plan.ticket}`);
}

const root = realpathSync(resolve(import.meta.dirname, ".."));
const runsDir = join(root, "factory", "runs");

// The working tree can contain research, local databases and credentials. Start from
// an empty directory and only copy the source needed to build this revision.
const files = [
  "AGENTS.md",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "next.config.ts",
  "agent/instructions.md",
  "db/schema.sql",
  "factory/README.md",
  "factory/check.mjs",
  "factory/routes.mjs",
  "factory/station.mjs",
  "factory/rehearse.mjs",
];
const entries = [...files, "app", "agent", "public", "factory/fixture"];
// lstat on a file alone does not catch a linked parent directory.
for (const entry of entries) {
  const source = join(root, entry);
  if (realpathSync(source) !== source) throw new Error(`Unexpected link in ${entry}`);
}
const station = resolve(mkdtempSync(join(tmpdir(), `podge-${name}-`)));
for (const entry of entries) {
  cpSync(join(root, entry), join(station, entry), {
    recursive: true,
    filter(source) {
      if (source === runsDir || source.startsWith(`${runsDir}${sep}`)) return false;
      const entryName = basename(source);
      if (entryName.startsWith(".") || entryName === "node_modules") return false;
      const stat = lstatSync(source);
      if (stat.isSymbolicLink()) throw new Error(`Unexpected link: ${entryName}`);
      if (files.includes(entry)) {
        if (!stat.isFile()) throw new Error(`Expected a file: ${entry}`);
        return true;
      }
      return stat.isDirectory() || (stat.isFile() && /\.(tsx?|svg|css)$/.test(entryName));
    },
  });
}

savePendingRoute(plan, station);
console.log(JSON.stringify({ ...plan, station }));
