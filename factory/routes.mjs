import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROUTES_DIR = join(resolve(import.meta.dirname, ".."), "factory", "runs", "routes");
const TICKET_RE = /^sa-([a-z][a-z0-9-]*)-([0-9a-f]{16})$/;
const PLAN_KEYS = ["ticket", "role", "profile", "model", "effort", "speed"];
const RECEIPT_KEYS = [...PLAN_KEYS, "child_id", "calls", "input_tokens", "output_tokens"];
const USAGE =
  "Usage: node factory/routes.mjs <verify TICKET CHILD_ID | discard TICKET | check | --help>\nExample: npm run --silent factory:route -- check";

const ok = (c, m) => {
  if (!c) throw new Error(m);
};
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string" && v.trim().length > 0 && !/[\0\r\n]/.test(v);
const isInt = (v, min = 0) => Number.isInteger(v) && v >= min;
const ticketRole = (t) => {
  const m = typeof t === "string" ? TICKET_RE.exec(t) : null;
  ok(m && m[1] !== "script" && m[1] !== "lead", "Invalid worker ticket");
  return m[1];
};
const recordPath = (ticket) => (ticketRole(ticket), join(ROUTES_DIR, `${ticket}.json`));
export const routeRecordExists = (ticket) => existsSync(recordPath(ticket));

function checkCore(o) {
  ok(isObj(o), "Invalid route payload");
  const role = ticketRole(o.ticket);
  ok(
    o.role === role &&
      o.profile === `sa-${role}` &&
      isStr(o.model) &&
      isStr(o.effort) &&
      o.speed === "standard",
    "Invalid route fields"
  );
  return { ticket: o.ticket, role, profile: o.profile, model: o.model, effort: o.effort, speed: o.speed };
}
function parsePlan(o, req = {}) {
  const base = checkCore(o);
  const risk = o.risk;
  ok(
    isStr(o.task) && o.data === "synthetic" && isInt(o.failures) && ["normal", "high"].includes(risk),
    "Invalid plan fields"
  );
  if (req.task !== undefined) {
    ok(
      o.task === req.task && o.failures === (req.failures ?? 0) && risk === (req.risk ?? "normal"),
      "Plan does not match the assignment"
    );
  }
  return { ...base, task: o.task, data: o.data, failures: o.failures, risk };
}
function parseReceipt(o, plan, childId) {
  const base = checkCore(o);
  for (const k of PLAN_KEYS) ok(base[k] === plan[k], `Receipt ${k} mismatch`);
  ok(
    isStr(o.child_id) && !/\s/.test(o.child_id) && (childId === undefined || o.child_id === childId),
    "Receipt child_id mismatch"
  );
  ok(
    isInt(o.calls, 1) &&
      (o.input_tokens === null || isInt(o.input_tokens)) &&
      (o.output_tokens === null || isInt(o.output_tokens)),
    "Invalid receipt counts"
  );
  return {
    ...base,
    child_id: o.child_id,
    calls: o.calls,
    input_tokens: o.input_tokens,
    output_tokens: o.output_tokens,
  };
}

function helper(args) {
  const script = join(
    process.env.FX_HOME || join(homedir(), ".fx"),
    "skills",
    "sa-routing",
    "scripts",
    "route.py"
  );
  let out;
  try {
    const [command, ...input] = args;
    const flags = command === "verify" ? ["--"] : [];
    out = execFileSync("python3", ["-B", script, command, ...flags, ...input], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    throw new Error(`Route helper failed${err?.status != null ? ` (exit ${err.status})` : ""}`);
  }
  try {
    return JSON.parse(out);
  } catch {
    throw new Error("Route helper returned invalid JSON");
  }
}

function saveRecord(ticket, record, exclusive) {
  mkdirSync(ROUTES_DIR, { recursive: true, mode: 0o700 });
  chmodSync(ROUTES_DIR, 0o700);
  const file = recordPath(ticket);
  const body = `${JSON.stringify(record, null, 2)}\n`;
  if (exclusive) {
    writeFileSync(file, body, { mode: 0o600, flag: "wx" });
    return chmodSync(file, 0o600);
  }
  const tmp = join(ROUTES_DIR, `.${ticket}.${process.pid}.${Date.now()}.tmp`);
  try {
    writeFileSync(tmp, body, { mode: 0o600, flag: "wx" });
    chmodSync(tmp, 0o600);
    renameSync(tmp, file);
  } catch (err) {
    try {
      unlinkSync(tmp);
    } catch {}
    throw err;
  }
}

function loadRecord(ticket) {
  const file = recordPath(ticket);
  ok(existsSync(file), `Missing route record: ${ticket}`);
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(`Malformed route record: ${ticket}`);
  }
  ok(isObj(raw), "Malformed route record");
  const plan = parsePlan(raw.plan);
  ok(
    plan.ticket === ticket &&
      (raw.status === "pending" || raw.status === "verified" || raw.status === "discarded"),
    "Invalid route record"
  );
  const receipt =
    raw.status === "verified"
      ? parseReceipt(raw.receipt, plan)
      : (ok(raw.receipt === null, "Unexpected receipt"), null);
  return { ...raw, status: raw.status, plan, receipt };
}

export function planRoute(task, opts = {}) {
  const args = ["plan", task, "--data", "synthetic"];
  if (opts.failures !== undefined) args.push("--failures", String(opts.failures));
  if (opts.risk !== undefined) args.push("--risk", opts.risk);
  return parsePlan(helper(args), { task, ...opts });
}
export function savePendingRoute(plan, station) {
  const clean = parsePlan(plan);
  saveRecord(
    clean.ticket,
    { status: "pending", plan: clean, receipt: null, station, created_at: new Date().toISOString() },
    true
  );
}

function check() {
  if (!existsSync(ROUTES_DIR)) return console.log("routes ok: 0 calls (0 verified, 0 discarded)");
  let pending = 0,
    malformed = 0,
    mismatched = 0,
    verified = 0,
    discarded = 0,
    totalCalls = 0;
  const callsByKey = new Map();
  for (const entry of readdirSync(ROUTES_DIR, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      malformed++;
      continue;
    }
    const ticket = entry.name.slice(0, -5);
    let rec;
    try {
      rec = loadRecord(ticket);
    } catch {
      malformed++;
      continue;
    }
    if (rec.status === "pending") {
      pending++;
      continue;
    }
    if (rec.status === "discarded") {
      discarded++;
      continue;
    }
    try {
      const live = parseReceipt(
        helper(["verify", ticket, rec.receipt.child_id]),
        rec.plan,
        rec.receipt.child_id
      );
      for (const k of RECEIPT_KEYS) ok(live[k] === rec.receipt[k], `Receipt ${k} mismatch`);
      verified++;
      totalCalls += live.calls;
      const key = `${live.role}/${live.model}`;
      callsByKey.set(key, (callsByKey.get(key) ?? 0) + live.calls);
    } catch {
      mismatched++;
    }
  }
  ok(
    pending === 0 && malformed === 0 && mismatched === 0,
    `routes check failed: ${pending} pending, ${malformed} malformed, ${mismatched} mismatched`
  );
  const summary = [...callsByKey.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, n]) => `${k}=${n}`)
    .join(", ");
  console.log(
    summary
      ? `routes ok: ${summary} (${totalCalls} calls, ${verified} verified, ${discarded} discarded)`
      : `routes ok: 0 calls (0 verified, ${discarded} discarded)`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.includes("--help") || args.includes("-h")) console.log(USAGE);
    else if (args[0] === "check" && args.length === 1) check();
    else if (args[0] === "discard" && args.length === 2) {
      const rec = loadRecord(args[1]);
      saveRecord(
        args[1],
        {
          ...rec,
          status: "discarded",
          retired_receipt: rec.receipt ?? rec.retired_receipt,
          receipt: null,
          discarded_at: rec.discarded_at ?? new Date().toISOString(),
        },
        false
      );
      console.log(JSON.stringify({ ticket: args[1], status: "discarded" }));
    } else if (args[0] === "verify" && args.length === 3) {
      ok(isStr(args[2]) && !/\s/.test(args[2]), "Invalid child_id");
      const rec = loadRecord(args[1]);
      ok(rec.status !== "discarded", `Ticket was discarded: ${args[1]}`);
      ok(
        rec.status !== "verified" || rec.receipt.child_id === args[2],
        `Ticket already verified for another worker: ${args[1]}`
      );
      const receipt = parseReceipt(helper(["verify", args[1], args[2]]), rec.plan, args[2]);
      saveRecord(
        args[1],
        { ...rec, status: "verified", receipt, verified_at: new Date().toISOString() },
        false
      );
      console.log(JSON.stringify(receipt));
    } else throw new Error(USAGE);
  } catch (err) {
    console.error(err instanceof Error ? err.message : "Route command failed");
    process.exit(1);
  }
}
