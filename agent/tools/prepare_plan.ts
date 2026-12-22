import { defineState } from "eve/context";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { requestText } from "../lib/artifact.ts";
import type { Answer } from "../lib/conversation.ts";
import { canonicalOrigin } from "../lib/origin.ts";
import { replyInThread, type Thread } from "../lib/thread.ts";

const thread = defineState<Thread | null>("podge.thread", () => null);

function response({ reply, focus }: Answer, principalId: string | undefined) {
  if (principalId?.startsWith("imessage:")) return { reply };
  const origin = canonicalOrigin(process.env.PODGE_ORIGIN);
  if (focus && origin) {
    return { reply, artifactUrl: `${origin}/artifacts/${focus.id}` };
  }
  return { reply };
}

export default defineTool({
  description:
    "Handle the owner's current text about a sample haircut or Friday date night. Prepare, refine, clarify, or record their explicit choice. Use once per relevant turn. No real bookings.",
  inputSchema: z.strictObject({
    search: requestText
      .optional()
      .describe(
        "Optional normalized search only: Find a haircut next week, After 3 pm, Thursday, Plan a Friday date night, Sauna, Climbing, Massage, Show all. Omit for decisions or status."
      ),
  }),
  outputSchema: z.object({ reply: z.string(), artifactUrl: z.url().optional() }),
  availableInSubagents: false,
  async execute({ search }, ctx) {
    const message = ctx.messages.findLast((item) => item.role === "user");
    const content = message?.content;
    const text =
      typeof content === "string"
        ? content
        : content?.length === 1 && content[0].type === "text"
          ? content[0].text
          : undefined;
    const { answer, next } = await replyInThread(
      thread.get(),
      ctx.session.auth.current,
      ctx.session.turn.sequence,
      text,
      search
    );
    if (next) thread.update(() => next);
    return response(answer, ctx.session.auth.current?.principalId);
  },
});
