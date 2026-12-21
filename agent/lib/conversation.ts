import { randomUUID } from "node:crypto";
import { type Artifact, type Change, requestText } from "./artifact.ts";
import { parseRequest } from "./planner.ts";
import { explicitReply } from "./reply.ts";
import { readArtifact, type Receipt } from "./store.ts";
import { applyChange, visiblePlan } from "./workspace.ts";

type Focus = Pick<Artifact, "id" | "revision"> & { offeredId?: string };
export type Answer = { reply: string; focus: Focus | null };

function answer(plan: Artifact, reply = plan.reply): Answer {
  const { id, revision, options, outcome } = plan;
  const focus: Focus = { id, revision };
  if (outcome.kind === "open" && options.length === 1) focus.offeredId = options[0].id;
  return { reply, focus };
}

function changed(plan: Artifact): Answer {
  const latest = visiblePlan(plan, new Date());
  return answer(latest, `That changed since my last message. ${latest.reply}`);
}

export function writtenAnswer(plan: Artifact): Answer {
  return answer(plan, plan.revision === 1 ? `Sample options: ${plan.reply}` : plan.reply);
}

export async function respondToText(
  owner: string,
  focus: Focus | null,
  text: string,
  search?: string
): Promise<Answer> {
  const result = await resolveText(owner, focus, text, search);
  return "artifact" in result ? writtenAnswer(result.artifact) : result;
}

// The model can normalize a search. It never supplies the owner, offer, revision or a decision.
export async function resolveText(
  owner: string,
  focus: Focus | null,
  text: string,
  search?: string,
  receipt?: Receipt
): Promise<Answer | { artifact: Artifact }> {
  const current = focus && (await readArtifact(owner, focus.id));
  if (focus && !current)
    return { reply: "I can’t find that plan. What should I look up again?", focus: null };
  if (current && current.revision !== focus?.revision) return changed(current);

  const raw = text.trim();
  if (current && /^(?:status|where are we|what did i pick|what are my options)\??$/i.test(raw)) {
    return answer(visiblePlan(current, new Date()));
  }
  // Only a direct answer to a specific offer can be as short as “yes”.
  const clarify = (reply: string): Answer => ({
    reply,
    focus: current && { id: current.id, revision: current.revision },
  });
  const decision = current && explicitReply(current, raw, focus?.offeredId);
  if (decision && "reply" in decision) return clarify(decision.reply);

  let change: Change;
  let previous = current;
  if (decision) {
    change = decision;
  } else {
    const query = requestText.safeParse(search ?? raw);
    if (!query.success) return clarify("What would you like me to look for?");
    const { kind } = parseRequest(query.data);
    if (kind && (current?.kind !== kind || current.outcome.kind !== "open")) previous = null;
    if (previous && previous.outcome.kind !== "open") {
      return clarify("Did you want to reopen that or start something else?");
    }
    change = { kind: "request", text: query.data };
  }

  const id = previous?.id ?? randomUUID();
  const result = await applyChange(
    owner,
    { id, expectedRevision: previous?.revision ?? 0, change },
    receipt
  );
  if ("artifact" in result) return result;
  if (result.status === 409) {
    const latest = await readArtifact(owner, id);
    if (latest) return changed(latest);
  }
  return clarify(result.error);
}
