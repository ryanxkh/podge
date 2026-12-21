import { defineEval } from "eve/evals";
import { z } from "zod";

type ScriptedTurn = {
  text: string;
  expected?: RegExp;
  tool?: "none" | "prepare_plan";
  search?: string;
};

const examples: ScriptedTurn[] = [
  {
    text: "How do I trim a hedge?",
    expected: /shears[\s\S]*new growth/i,
    tool: "none",
  },
  {
    text: "I could use a trim next week",
    expected: /Sample options:[\s\S]*Alex at North Studio[\s\S]*\$45[\s\S]*\$22\.50/,
    tool: "prepare_plan",
    search: "Find a haircut next week",
  },
  {
    text: "Thursday",
    expected: /Alex at North Studio[\s\S]*4:15 pm[\s\S]*Does that time work\?/,
    tool: "prepare_plan",
  },
  {
    text: "Quick side question: what's a good trail snack for the fictional Oakport loop?",
    expected: /almonds[\s\S]*cherries[\s\S]*Oakport/i,
    tool: "none",
  },
  {
    text: "Yes",
    expected: /Which haircut should I save\?[\s\S]*start time/i,
    tool: "prepare_plan",
  },
  {
    text: "Thursday at 4:15 works",
    expected: /Saved your choice:[\s\S]*4:15 pm[\s\S]*Nothing was booked/i,
    tool: "prepare_plan",
  },
  {
    text: "I could use a trim next week",
    expected: /already handled that message\. Nothing changed\./i,
    tool: "prepare_plan",
    search: "Find a haircut next week",
  },
  {
    text: "Where are we?",
    expected: /Saved your choice:[\s\S]*4:15 pm[\s\S]*Nothing was booked/i,
    tool: "prepare_plan",
  },
  {
    text: "Plan Friday dinner next week",
    expected: /\$113[\s\S]*\$144[\s\S]*\$265/,
    tool: "prepare_plan",
  },
  {
    text: "Make it a sauna night",
    expected: /Juniper Baths[\s\S]*Steam Bowl[\s\S]*\$144/,
    tool: "prepare_plan",
  },
  {
    text: "Skip it",
    expected: /skip|leave it|dropped/i,
    tool: "prepare_plan",
  },
];

export default defineEval({
  description: "Rehearse one private mixed thread, without a browser or an external message.",
  async test(t) {
    const session = await t.session();
    const custom = process.env.PODGE_REHEARSAL_TURNS;
    const turns: ScriptedTurn[] = custom
      ? z
          .array(z.string().trim().min(1))
          .parse(JSON.parse(custom))
          .map((text) => ({ text }))
      : examples;
    for (const step of turns) {
      const turn = await session.send(step.text);
      turn.succeeded();
      if (step.tool === "none") {
        turn.usedNoTools();
        turn.notCalledTool("prepare_plan");
      } else if (step.tool === "prepare_plan") {
        turn.calledTool("prepare_plan", {
          count: 1,
          input: step.search
            ? { search: step.search }
            : (value) => typeof value === "object" && value !== null && !("search" in value),
        });
      }
      if (step.expected) turn.messageIncludes(step.expected);
      t.log(`Owner: ${step.text}\nPodge: ${turn.reply}`);
    }
    t.noFailedCalls();
  },
});
