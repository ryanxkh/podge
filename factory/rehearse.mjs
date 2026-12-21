import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

if (process.env.VERCEL || process.env.VERCEL_ENV) throw new Error("Local fixture only.");
const root = resolve(import.meta.dirname, "..");
const work = mkdtempSync(join(tmpdir(), "podge-thread-"));
try {
  // A separate Eve agent, no live channel, account environment, web UI or provider model.
  const copy = (src, dest = src) => cpSync(join(root, src), join(work, dest), { recursive: true });
  symlinkSync(join(root, "node_modules"), join(work, "node_modules"), "dir");
  mkdirSync(join(work, "agent", "channels"), { recursive: true });
  for (const path of ["package.json", "tsconfig.json", "agent/lib", "agent/tools", "agent/instructions.md"])
    copy(path);
  copy("factory/fixture/agent.ts", "agent/agent.ts");
  copy("factory/fixture/sandbox.ts", "agent/sandbox.ts");
  copy("factory/fixture/eve.ts", "agent/channels/eve.ts");
  copy("factory/fixture/evals.config.ts", "evals/evals.config.ts");
  copy("factory/fixture/thread.eval.ts", "evals/thread.eval.ts");
  process.env.PODGE_LOCAL_DEMO = "1";
  process.env.PODGE_DATA_DIR = join(work, "data");
  delete process.env.DATABASE_URL;
  const turns = process.argv.slice(2);
  const run = spawnSync(join(root, "node_modules/.bin/eve"), ["eval", "--verbose", "--skip-report"], {
    cwd: work,
    stdio: "inherit",
    env: {
      PATH: process.env.PATH,
      HOME: work,
      EVE_TELEMETRY_DISABLED: "1",
      NEXT_TELEMETRY_DISABLED: "1",
      npm_config_offline: "true",
      npm_config_ignore_scripts: "true",
      PODGE_LOCAL_DEMO: "1",
      PODGE_DATA_DIR: process.env.PODGE_DATA_DIR,
      PODGE_REHEARSAL_TURNS: turns.length ? JSON.stringify(turns) : undefined,
    },
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error("The browser-free Eve conversation did not pass.");
  if (!turns.length) {
    const { listArtifacts } = await import("../agent/lib/store.ts");
    const plans = await listArtifacts("passport:fictional-owner");
    assert.equal(plans.length, 2);
    const haircut = plans.find((plan) => plan.kind === "haircut");
    const dateNight = plans.find((plan) => plan.kind === "date-night");
    assert.deepEqual(haircut?.outcome, { kind: "select", by: "owner", optionId: "north-alex" });
    assert.equal(haircut?.revision, 3);
    assert.deepEqual(dateNight?.outcome, { kind: "decline" });
    assert.equal(dateNight?.revision, 3);
    console.log(
      "One mixed thread, two saved artifacts, three revisions each. No browser, model provider or phone line."
    );
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
