import { defineAgent } from "eve";
import { mockModel } from "eve/evals";
import { z } from "zod";

const directAnswers: readonly [RegExp, string][] = [
  [
    /\bhedge\b/i,
    "Use sharp shears, keep the base slightly wider than the top for sunlight, and trim only new growth.",
  ],
  [
    /\boakport\b.*\bsnack\b|\btrail snack\b/i,
    "Roasted almonds and dried cherries are an easy trail snack for the fictional Oakport loop.",
  ],
];

const haircutTrim = /\b(?:need|want|get|find|could use|['’]d like)\b[^?.!]*\ba trim\b/i;

// Only the test agent uses this model. It handles ordinary direct-answer routing
// and search normalization; neither tool choices nor tool answers are scripted here.
export default defineAgent({
  defaultTools: false,
  model: mockModel(({ messages, lastUserMessage, toolResults }) => {
    if (messages.at(-1)?.role === "tool") {
      return z.object({ reply: z.string() }).parse(toolResults.at(-1)?.output).reply;
    }
    const text = (lastUserMessage ?? "").trim();
    const direct = directAnswers.find(([pattern]) => pattern.test(text));
    if (direct) return direct[1];
    const input = haircutTrim.test(text) ? { search: "Find a haircut next week" } : {};
    return { toolCalls: [{ name: "prepare_plan", input }] };
  }),
});
