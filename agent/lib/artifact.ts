import { z } from "zod";

const text = z.string().trim().min(1).max(500);
const optionId = z.string().regex(/^[a-z0-9-]{1,48}$/);
export const artifactId = z.uuidv4();

const option = z.strictObject({
  id: optionId,
  title: text,
  date: z.iso.date(),
  start: z.iso.time({ precision: -1 }),
  durationMinutes: z.int().positive(),
  travelMinutes: z.int().nonnegative(),
  freeBeforeMinutes: z.int().nonnegative(),
  priceCents: z.int().nonnegative(),
  dinnerEstimateCents: z.int().positive().optional(),
  lateFeeCents: z.int().nonnegative(),
  priceNote: text,
  terms: text,
  reason: text,
  stops: z
    .array(z.strictObject({ time: z.iso.time({ precision: -1 }), name: text, place: text }))
    .min(1)
    .max(4),
});

const selection = z.strictObject({ kind: z.literal("select"), optionId });
const decline = z.strictObject({ kind: z.literal("decline") });
const outcome = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("open") }),
  selection.extend({ by: z.enum(["owner", "rule"]) }),
  decline,
]);

export const artifactSchema = z.strictObject({
  id: artifactId,
  revision: z.int().positive(),
  updatedAt: z.iso.datetime(),
  kind: z.enum(["haircut", "date-night"]),
  title: text,
  weekOf: z.iso.date(),
  preference: text,
  reply: text,
  options: z.array(option).max(10),
  outcome,
});

export const requestText = z.string().trim().min(1).max(240);

export type Artifact = z.infer<typeof artifactSchema>;
export type Option = z.infer<typeof option>;
export type Change =
  | { kind: "request"; text: string }
  | z.infer<typeof selection>
  | z.infer<typeof decline>
  | { kind: "reopen" }
  | { kind: "apply-rule" };
export type Command = { id: string; expectedRevision: number; change: Change };

export function estimatedTotal(option: Option) {
  return option.priceCents + (option.dinnerEstimateCents ?? 0);
}

const centralClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function isUpcoming(option: Option, now: Date, minimumFreeMinutes = 0) {
  const lead = Math.max(option.travelMinutes, minimumFreeMinutes);
  // An open calendar isn't enough if we'd already have to be on the way.
  const arrivalMinute = Math.ceil(now.getTime() / 60_000) + lead;
  return (
    option.freeBeforeMinutes >= lead &&
    `${option.date} ${option.start}` >= centralClock.format(arrivalMinute * 60_000)
  );
}

export const exampleRule =
  "Alex at North Studio, weekdays after 3 pm, up to $50, with at least 30 minutes free before the cut. The $22.50 late fee is allowed.";
