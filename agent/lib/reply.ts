import { exampleRule, type Artifact, type Change, type Option } from "./artifact.ts";

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });

function matches(option: Option, reference: string): boolean {
  const day = weekday.format(new Date(option.date)).toLowerCase();
  const days = [day, day.slice(0, 3)];
  if (days.includes(reference)) return true;
  if (option.stops.length > 1) {
    const activity = option.title.split(" & ")[0];
    if ([activity, option.stops[0].name].some((name) => name.toLowerCase() === reference)) return true;
  }

  const hour = Number(option.start.slice(0, 2));
  const clock = `${hour % 12 || 12}:${option.start.slice(3)}`;
  const times = [option.start, clock, `${clock} ${hour < 12 ? "am" : "pm"}`];
  const value = reference.replace(/(\d) ?([ap])\.?m\.?$/, "$1 $2m");
  return times.some(
    (time) => value === time || days.some((d) => value === `${d} at ${time}` || value === `${d} ${time}`)
  );
}

export function explicitReply(
  plan: Artifact,
  text: string,
  offeredId?: string
): Exclude<Change, { kind: "request" }> | { reply: string } | undefined {
  const input = text
    .trim()
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .replace(/[.!]$/, "")
    .replace(/^please /, "")
    .replace(/,? please$/, "");
  if (/^what(?:'s| is) the (?:sample )?rule\??$/.test(input)) return { reply: exampleRule };
  if (/^reopen(?: it| the plan| this plan)?$/.test(input)) return { kind: "reopen" };
  const refusal = /^(?:skip|decline)(?: (.+))?$/.exec(input);
  if (refusal) {
    const target = refusal[1];
    if (!target || /^(?:it|this|that|this plan|the plan)$/.test(target)) return { kind: "decline" };
    if (plan.kind === "date-night" && /^(?:the )?(?:friday )?(?:dinner|date night)$/.test(target))
      return { kind: "decline" };
    if (plan.kind === "haircut" && /^(?:the |my )?haircut$/.test(target)) return { kind: "decline" };
    return {
      reply: `Did you mean to drop the ${plan.kind === "haircut" ? "haircut" : "Friday plans"}? Say “skip it” if so.`,
    };
  }
  if (/^(?:no,? thanks|i(?:'ve)? already (?:booked|handled) it)$/.test(input)) return { kind: "decline" };
  if (/^(?:apply|use) the (?:sample )?rule$/.test(input)) {
    if (plan.kind !== "haircut")
      return { reply: "The sample rule is only for haircuts. Which activity would you like?" };
    if (plan.options.length) return { kind: "apply-rule" };
  }
  if (/\b(?:book(?:ed)?|reserve|cancel|pay)\b/.test(input)) {
    return {
      reply:
        "I can save a choice, not book, cancel or pay. Reply with one offered start time or “skip it”.",
    };
  }

  // A bare day or activity refines the plan. Match the whole decision, never a substring.
  const assent = /^(?:yes|yep|that one|take that one|that works)$/.test(input);
  const choose = /^(?:take|pick|choose|select|i'll take|let's do|let's go with) (?:the )?(.+?)(?: one)?$/;
  const choice =
    choose.exec(input)?.[1] ??
    /^(.+) works(?: for me)?$/.exec(input)?.[1] ??
    (/^(?:[a-z]+ at )?\d{1,2}:\d{2}/.test(input) ? input : undefined);
  if (assent || choice) {
    const offered = plan.options.filter((option) =>
      assent ? option.id === offeredId : choice && matches(option, choice)
    );
    if (offered.length === 1) return { kind: "select", optionId: offered[0].id };
  } else {
    const uncertain =
      /\b(?:yes|no|nope|not|don't|never|both|either|neither|or|one|option|go ahead|take|pick|choose|works|skip|decline|reopen|rule)\b/;
    const code = /^(?:#?\d+\w*|[a-z]\d*|[\w-]+-\w+)$/;
    if (!uncertain.test(input) && !code.test(input) && !/^\w+ and \w+$/.test(input)) return;
  }

  if (!plan.options.length)
    return { reply: "There’s nothing to choose yet. Try “Show all” or “Next week”." };
  const reply =
    plan.kind === "haircut"
      ? "Which haircut should I save? Text one offered start time with am or pm, or “skip it”."
      : "Which pairing should I save? Say “let’s do” and one offered activity, or “skip it”.";
  return { reply };
}
