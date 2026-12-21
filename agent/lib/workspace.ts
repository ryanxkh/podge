import {
  artifactSchema,
  isUpcoming,
  type Artifact,
  type Change,
  type Command,
  type Option,
} from "./artifact.ts";
import { describeChoice, propose, recommend } from "./planner.ts";
import { readArtifact, saveArtifact, type Receipt } from "./store.ts";

type Result = { artifact: Artifact } | { status: 404 | 409 | 422; error: string };
const stale = {
  status: 409,
  error: "This plan changed. Review the latest version before continuing.",
} satisfies Result;

const missing = {
  status: 404,
  error: "I couldn’t find that request. What should I look up again?",
} satisfies Result;

// Hide expired offers on reads, but never issue new terms or advance a revision on GET.
export function visiblePlan(plan: Artifact, now: Date): Artifact {
  if (plan.outcome.kind !== "open") return plan;
  const options = plan.options.filter((option) => isUpcoming(option, now));
  if (options.length === plan.options.length) return plan;
  return { ...plan, options, reply: recommend(options, plan.preference) };
}

function fitsSampleRule(option: Option, now: Date) {
  const barber = option.stops[0];
  const day = new Date(`${option.date}T12:00:00Z`).getUTCDay();
  return (
    barber?.name === "Alex" &&
    barber.place === "North Studio" &&
    day >= 1 &&
    day <= 5 &&
    option.start > "15:00" &&
    option.priceCents <= 5000 &&
    option.lateFeeCents <= 2250 &&
    isUpcoming(option, now, 30)
  );
}

function decide(
  plan: Artifact,
  change: Exclude<Change, { kind: "request" }>,
  now: Date
): Artifact | { error: string } {
  const updated = { ...plan, revision: plan.revision + 1, updatedAt: now.toISOString() };
  const available = plan.options.filter((option) => isUpcoming(option, now));
  if (change.kind === "reopen") {
    if (plan.outcome.kind === "open") return { error: "This plan is already open." };
    if (!available.length) {
      return propose(plan.id, { ...plan, outcome: { kind: "open" } }, "Show all", now);
    }
    return {
      ...updated,
      options: available,
      outcome: { kind: "open" },
      reply: recommend(available, plan.preference),
    };
  }
  if (plan.outcome.kind !== "open")
    return { error: "That’s already closed. Say “reopen it” to change your mind." };
  if (change.kind === "decline") {
    return {
      ...updated,
      outcome: { kind: "decline" },
      reply: "Got it. I’ll leave it there. I didn’t book anything.",
    };
  }

  const choice =
    change.kind === "select"
      ? available.find((option) => option.id === change.optionId)
      : plan.kind === "haircut" && available.find((option) => fitsSampleRule(option, now));
  if (!choice) {
    return {
      error:
        change.kind === "select"
          ? "That time’s no longer available. Say “show all” for the remaining openings."
          : "None of these times meet the sample rule. Pick a time yourself or broaden the search.",
    };
  }
  const by = change.kind === "select" ? "owner" : "rule";
  return {
    ...updated,
    outcome: { kind: "select", optionId: choice.id, by },
    reply:
      by === "rule"
        ? `The sample rule picked ${describeChoice(choice)}. Nothing was booked.`
        : `Saved your choice: ${describeChoice(choice)}. Nothing was booked.`,
  };
}

export async function applyChange(owner: string, command: Command, receipt?: Receipt): Promise<Result> {
  const { id, expectedRevision, change } = command;
  const current = await readArtifact(owner, id);
  if (!current && expectedRevision !== 0) return missing;
  if (current && current.revision !== expectedRevision) return stale;

  const now = new Date();
  const next =
    change.kind === "request"
      ? propose(id, current, change.text, now)
      : current && decide(current, change, now);
  if (!next) return missing;
  if ("error" in next) return { status: 422, error: next.error };
  const artifact = artifactSchema.parse(next);
  return (await saveArtifact(owner, expectedRevision, artifact, receipt)) ? { artifact } : stale;
}
