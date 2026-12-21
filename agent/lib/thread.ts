import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { SessionAuth } from "eve/context";
import { resolveText, writtenAnswer, type Answer } from "./conversation.ts";
import { readArtifact, readPlanWrite, type Receipt } from "./store.ts";
import { visiblePlan } from "./workspace.ts";

export type Thread = {
  owner: string;
  messageId: string;
  turn: number;
  answer: Answer;
  // Old sessions know only messageId. Keep earlier IDs, not answers, for the
  // life of this queued session: linear space and lookup, no eviction window.
  earlierIds?: string[];
};

// The model may choose a different search on retry. Bind the owner's message
// and the exact pre-write checkpoint instead, independent of JSON key order.
function receiptFor(owner: string, messageId: string, turn: number, text: string, last: Thread | null): Receipt {
  const digest = (...values: unknown[]) =>
    createHash("sha256").update(JSON.stringify([owner, messageId, ...values])).digest("hex");
  const focus = last?.answer.focus;
  return {
    messageKey: digest(),
    inputKey: digest(turn, text),
    priorKey: digest(
      last?.messageId,
      last?.turn,
      last?.earlierIds ?? [],
      last?.answer.reply,
      focus?.id,
      focus?.revision,
      focus?.offeredId
    ),
  };
}

export async function replyInThread(
  last: Thread | null,
  owner: SessionAuth["current"],
  turn: number,
  text?: string,
  search?: string
): Promise<{ answer: Answer; next?: Thread }> {
  const messageId = owner?.attributes.messageId;
  if (
    owner?.authenticator !== "podge-imessage" ||
    owner.principalType !== "user" ||
    typeof messageId !== "string" ||
    !messageId ||
    (last && last.owner !== owner.principalId)
  ) {
    throw new Error("A paired owner message is required.");
  }

  const handled = { answer: { reply: "I already handled that message. Nothing changed.", focus: null } };
  const checkpointed = last?.messageId === messageId && last.turn === turn;
  if (!checkpointed && (last?.messageId === messageId || last?.earlierIds?.includes(messageId))) {
    return handled;
  }
  if (!text?.trim()) {
    return { answer: { reply: "Could you send that as a single text?", focus: null } };
  }

  const principal = owner.principalId;
  const receipt = receiptFor(principal, messageId, turn, text, last);
  const finish = (answer: Answer) => {
    const earlierIds = last ? [...(last.earlierIds ?? []), last.messageId] : [];
    return { answer, next: { owner: principal, messageId, turn, answer, earlierIds } };
  };
  const recover = async () => {
    const plan = await readPlanWrite(principal, receipt, checkpointed);
    if (!plan) return null;
    if (plan === "handled") return handled;
    const answer = writtenAnswer(visiblePlan(plan, new Date()));
    if (checkpointed) return isDeepStrictEqual(last.answer, answer) ? { answer } : handled;
    return finish(answer);
  };
  const recovered = await recover();
  if (recovered) return recovered;
  if (checkpointed) {
    // Legacy and read-only turns have no write receipt. A status may already
    // reflect a partially elapsed week, but never replay an older list of slots.
    const { focus, reply } = last.answer;
    if (focus) {
      const plan = await readArtifact(principal, focus.id);
      if (!plan || plan.revision !== focus.revision) return handled;
      const visible = visiblePlan(plan, new Date());
      if (visible.options.length !== plan.options.length && reply !== visible.reply) return handled;
      if (focus.offeredId && !visible.options.some((option) => option.id === focus.offeredId)) return handled;
    }
    return { answer: last.answer };
  }

  // Eve counts every turn, including redeliveries and turns without this tool.
  let focus = last?.answer.focus ?? null;
  if (focus && last?.turn !== turn - 1) focus = { id: focus.id, revision: focus.revision };
  const result = await resolveText(principal, focus, text, search, receipt);
  if ("artifact" in result) return finish(writtenAnswer(result.artifact));
  // A concurrent delivery may have won before any read, not just at the CAS.
  return (await recover()) ?? finish(result);
}
