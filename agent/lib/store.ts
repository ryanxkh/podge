import { createHash } from "node:crypto";
import { closeSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { artifactSchema, type Artifact } from "./artifact.ts";
import { localDemo } from "./mode.ts";

type Row = Record<string, unknown>;

export type Receipt = { messageKey: string; inputKey: string; priorKey: string };

const recordWrite = `INSERT INTO podge_plan_writes
  (owner_key, message_key, input_key, prior_key, id, revision)`;

async function query(
  owner: string,
  sql: string,
  args: (string | number)[] = [],
  receipt?: Receipt
): Promise<Row[]> {
  if (!owner) throw new Error("Missing artifact owner");
  const params = [createHash("sha256").update(owner).digest("hex"), ...args];
  if (!localDemo) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Artifact database not configured");
    const { neon, NeonDbError } = await import("@neondatabase/serverless");
    const db = neon(url);
    if (!receipt) return db.query(sql, params);

    // Only a successful compare-and-swap emits a receipt. A duplicate message
    // must abort the entire statement, including a racing insert with a new UUID.
    const n = params.length;
    try {
      return await db.query(
        `WITH saved AS (${sql}) ${recordWrite}
         SELECT $1, $${n + 1}, $${n + 2}, $${n + 3}, id, revision FROM saved RETURNING id`,
        [...params, receipt.messageKey, receipt.inputKey, receipt.priorKey]
      );
    } catch (error) {
      if (
        error instanceof NeonDbError &&
        error.code === "23505" &&
        error.constraint === "podge_plan_writes_message"
      ) return [];
      throw error;
    }
  }

  const { DatabaseSync } = await import("node:sqlite");
  const directory = process.env.PODGE_DATA_DIR || join(process.cwd(), ".podge");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const file = join(directory, "artifacts.sqlite");
  closeSync(openSync(file, "a", 0o600));
  const db = new DatabaseSync(file, { timeout: 5000 });
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS podge_artifacts (
        owner_key TEXT NOT NULL, id TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK (revision > 0),
        updated_at TEXT NOT NULL, document TEXT NOT NULL,
        PRIMARY KEY (owner_key, id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS podge_artifacts_recent
        ON podge_artifacts (owner_key, updated_at DESC, id DESC);
      CREATE TABLE IF NOT EXISTS podge_plan_writes (
        seq INTEGER PRIMARY KEY, owner_key TEXT NOT NULL, message_key TEXT NOT NULL,
        input_key TEXT NOT NULL, prior_key TEXT NOT NULL,
        id TEXT NOT NULL, revision INTEGER NOT NULL CHECK (revision > 0),
        UNIQUE (owner_key, message_key)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS podge_plan_writes_latest ON podge_plan_writes (owner_key, seq);
    `);
    // SQLite treats Postgres's numbered placeholders as named parameters.
    const bindings = Object.fromEntries(params.map((value, i) => [`$${i + 1}`, value]));
    if (!receipt) return db.prepare(sql).all(bindings);

    db.exec("BEGIN IMMEDIATE");
    try {
      const rows = db.prepare(sql).all(bindings);
      const saved = rows[0];
      if (saved) {
        const claim = db.prepare(`${recordWrite} VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (owner_key, message_key) DO NOTHING`);
        const { changes } = claim.run(
          params[0],
          receipt.messageKey,
          receipt.inputKey,
          receipt.priorKey,
          saved.id,
          saved.revision
        );
        if (!changes) {
          db.exec("ROLLBACK");
          return [];
        }
      }
      db.exec("COMMIT");
      return rows;
    } catch (error) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw error;
    }
  } finally {
    db.close();
  }
}

function decode({ document, id, revision }: Row): Artifact {
  let artifact: Artifact;
  try {
    artifact = artifactSchema.parse(typeof document === "string" ? JSON.parse(document) : document);
  } catch {
    throw new Error("Invalid stored artifact");
  }
  if (artifact.id !== id || artifact.revision !== Number(revision)) {
    throw new Error("Stored artifact identity or revision mismatch");
  }
  return artifact;
}

const select = "SELECT id, revision, document FROM podge_artifacts WHERE owner_key = $1";

export async function readArtifact(owner: string, id: string): Promise<Artifact | null> {
  const [row] = await query(owner, `${select} AND id = $2`, [id]);
  return row ? decode(row) : null;
}

// Missing means the message can still write. An obsolete or conflicting receipt
// stays handled even if the caller lost the entire Eve checkpoint.
export async function readPlanWrite(
  owner: string,
  receipt: Receipt,
  checkpointed: boolean
): Promise<Artifact | "handled" | null> {
  const [row] = await query(
    owner,
    `SELECT w.input_key, w.prior_key, a.id, a.revision, a.document
     FROM podge_plan_writes w LEFT JOIN podge_artifacts a
       ON a.owner_key = w.owner_key AND a.id = w.id AND a.revision = w.revision
       AND w.seq = (SELECT MAX(seq) FROM podge_plan_writes WHERE owner_key = $1)
     WHERE w.owner_key = $1 AND w.message_key = $2`,
    [receipt.messageKey]
  );
  if (!row) return null;
  if (!row.id || row.input_key !== receipt.inputKey || (!checkpointed && row.prior_key !== receipt.priorKey))
    return "handled";
  return decode(row);
}

export async function listArtifacts(owner: string): Promise<Artifact[]> {
  const rows = await query(owner, `${select} ORDER BY updated_at DESC, id DESC LIMIT 50`);
  return rows.map(decode);
}

export async function saveArtifact(
  owner: string,
  expectedRevision: number,
  artifact: Artifact,
  receipt?: Receipt
): Promise<boolean> {
  const parsed = artifactSchema.safeParse(artifact);
  if (!parsed.success) throw new Error("Invalid artifact");
  const { id, revision, updatedAt } = parsed.data;
  if (revision !== expectedRevision + 1) return false;
  const args = [id, revision, new Date(updatedAt).toISOString(), JSON.stringify(parsed.data)];
  const sql = expectedRevision === 0
    ? `INSERT INTO podge_artifacts (owner_key, id, revision, updated_at, document)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (owner_key, id) DO NOTHING RETURNING id, revision`
    : `UPDATE podge_artifacts SET revision = $3, updated_at = $4, document = $5
       WHERE owner_key = $1 AND id = $2 AND revision = $6 RETURNING id, revision`;
  if (expectedRevision !== 0) args.push(expectedRevision);
  const rows = await query(owner, sql, args, receipt);
  return rows.length === 1;
}
