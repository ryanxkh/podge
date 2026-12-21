import { estimatedTotal, type Artifact, type Option } from "../agent/lib/artifact";

const day = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const hour = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
});

// A plan's civil dates and times are already in the venue's time zone.
export const formatDay = (date: string) => day.format(new Date(`${date}T12:00:00Z`));
export const formatTime = (time: string) => hour.format(new Date(`2000-01-01T${time}:00Z`));
export function price(option: Option) {
  const amount = currency.format(estimatedTotal(option) / 100);
  return option.dinnerEstimateCents ? `Est. ${amount}` : amount;
}
export const cover = (kind: Artifact["kind"]) => (kind === "haircut" ? "/cut.svg" : "/evening.svg");

export function statusOf({ outcome }: Artifact) {
  if (outcome.kind === "select") return "Selected";
  return outcome.kind === "open" ? "Open" : "Declined";
}

export function isPick({ outcome }: Artifact, option: Option) {
  return outcome.kind === "select" && outcome.optionId === option.id;
}

export function summaryOf(plan: Artifact) {
  if (plan.outcome.kind === "open" && !plan.options.length)
    return `No upcoming matches for “${plan.preference}” in this sample week.`;
  // The remaining lines of an open reply are a conversation, not part of the reader.
  return plan.reply.split("\n", 1)[0];
}

export function exportPlan(plan: Artifact) {
  const entries = plan.options.map((item) =>
    [
      `## ${item.title}${isPick(plan, item) ? " (Selected)" : ""}`,
      `${item.date} · ${formatTime(item.start)} CT · ${price(item)}. ${item.priceNote}`,
      `${item.durationMinutes} min · ${item.travelMinutes} min travel`,
      item.reason,
      ...item.stops.map((s) => `- ${formatTime(s.time)}: ${s.name}, ${s.place}`),
      item.terms,
    ].join("\n")
  );
  const markdown = [
    `# ${plan.title}`,
    `Podge · Fictional sample · ${statusOf(plan)} · Revision ${plan.revision}`,
    "All times are Central. Nothing has been booked.",
    summaryOf(plan),
    ...entries,
  ].join("\n\n");
  return `data:text/markdown;charset=utf-8,${encodeURIComponent(markdown)}`;
}
