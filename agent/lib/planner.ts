import { estimatedTotal, isUpcoming, type Artifact, type Option } from "./artifact.ts";

type Kind = Artifact["kind"];
type Stop = Option["stops"][number];
type Fixture = Omit<Option, "date" | "start" | "freeBeforeMinutes" | "stops" | "dinnerEstimateCents"> & {
  day: number;
  freeFrom: string;
  freeUntil: string;
} & ({ stops: [Stop]; dinnerEstimateCents?: never } | { stops: [Stop, Stop]; dinnerEstimateCents: number });

// Ordered by recommendation. The calendar windows and offers are both fictional.
function fixtures(kind: Kind): Fixture[] {
  if (kind === "haircut") {
    const openings = [
      {
        id: "north-alex",
        day: 3,
        time: "16:15",
        freeFrom: "15:20",
        freeUntil: "17:30",
        reason: "That leaves 55 minutes for a 12-minute ride.",
      },
      {
        id: "north-alex-tue",
        day: 1,
        time: "09:30",
        freeFrom: "08:45",
        freeUntil: "11:00",
        reason: "The early start gets you back by 10:27 am.",
      },
      {
        id: "north-alex-wed",
        day: 2,
        time: "17:30",
        freeFrom: "17:10",
        freeUntil: "18:45",
        reason: "It’s a tight fit: the 12-minute ride leaves 8 minutes to spare.",
      },
      {
        id: "north-alex-fri",
        day: 4,
        time: "10:30",
        freeFrom: "09:45",
        freeUntil: "12:15",
        reason: "You get a later start and still make it back before 11:30 am.",
      },
      {
        id: "north-alex-mon",
        day: 0,
        time: "14:00",
        freeFrom: "13:50",
        freeUntil: "15:30",
        reason: "The 10-minute gap is too short for the 12-minute ride.",
      },
    ];
    return openings.map(
      ({ time, ...slot }): Fixture => ({
        ...slot,
        title: "Alex at North Studio",
        stops: [{ time, name: "Alex", place: "North Studio" }],
        durationMinutes: 45,
        travelMinutes: 12,
        priceCents: 4500,
        lateFeeCents: 2250,
        priceNote: "Wash, cut and finish. Tax included, tip extra.",
        terms: "Cancel at least 24 hours ahead. Later cancellations and no-shows cost $22.50.",
      })
    );
  }
  return [
    {
      id: "climbing",
      title: "Climbing & tacos",
      day: 4,
      freeFrom: "17:00",
      freeUntil: "22:00",
      stops: [
        { time: "17:45", name: "Bouldering", place: "Switchyard Climbing" },
        { time: "19:30", name: "Tacos", place: "Mesa Verde" },
      ],
      durationMinutes: 180,
      travelMinutes: 15,
      priceCents: 5800,
      lateFeeCents: 2900,
      dinnerEstimateCents: 5500,
      priceNote: "Two passes and shoe rentals",
      terms: "Cancel the climb 12 hours ahead or pay $29 for the pair. Dinner is walk-in only.",
      reason: "A 10-minute walk leaves 20 minutes to change after a 75-minute climb.",
    },
    {
      id: "sauna",
      title: "Sauna & ramen",
      day: 4,
      freeFrom: "17:00",
      freeUntil: "22:00",
      stops: [
        { time: "18:15", name: "Sauna and cold plunge", place: "Juniper Baths" },
        { time: "19:45", name: "Ramen", place: "Steam Bowl" },
      ],
      durationMinutes: 165,
      travelMinutes: 20,
      priceCents: 9600,
      lateFeeCents: 4800,
      dinnerEstimateCents: 4800,
      priceNote: "Two circuit passes and towels",
      terms: "Bring swimsuits. Cancel the baths 24 hours ahead or pay $48 for both. No dinner deposit.",
      reason: "An hour in the baths leaves 30 minutes to change and walk a block.",
    },
    {
      id: "massage",
      title: "Massage & handmade pasta",
      day: 4,
      freeFrom: "17:00",
      freeUntil: "22:00",
      stops: [
        { time: "18:30", name: "Couples massage", place: "Fern House" },
        { time: "20:00", name: "Pasta", place: "Olive & Ash" },
      ],
      durationMinutes: 180,
      travelMinutes: 18,
      priceCents: 18000,
      lateFeeCents: 9000,
      dinnerEstimateCents: 8500,
      priceNote: "Two 60-minute massages",
      terms: "Cancel the massages 24 hours ahead or pay $90 for the pair. Dinner has no cancellation fee.",
      reason: "Dinner is next door, so there’s no rush after the massages.",
    },
  ];
}

const chicago = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago" });
const dateLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});

// Use UTC for arithmetic on civil dates, not elapsed hours across Chicago DST changes.
function plusDays(date: Date, days: number): string {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy.toISOString().slice(0, 10);
}

function weekStarts(now: Date) {
  const parts = Object.fromEntries(
    chicago.formatToParts(now).map(({ type, value }) => [type, Number(value)])
  );
  const today = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const sinceMonday = (today.getUTCDay() + 6) % 7;
  return { thisWeek: plusDays(today, -sinceMonday), nextWeek: plusDays(today, 7 - sinceMonday) };
}

function minutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

function offers(kind: Kind, weekOf: string, now: Date): Option[] {
  return fixtures(kind).flatMap(({ day, freeFrom, freeUntil, ...slot }) => {
    const start = slot.stops[0].time;
    const freeBeforeMinutes = minutes(start) - minutes(freeFrom);
    const back = minutes(start) + slot.durationMinutes + slot.travelMinutes;
    if (back > minutes(freeUntil)) return [];
    const priceNote =
      slot.dinnerEstimateCents === undefined
        ? slot.priceNote
        : `${slot.priceNote}: ${dollars(slot.priceCents)}. Dinner for two: about ${dollars(slot.dinnerEstimateCents)}. Both include estimated tax, not tips.`;
    const option = { ...slot, start, freeBeforeMinutes, priceNote, date: plusDays(new Date(weekOf), day) };
    return isUpcoming(option, now) ? [option] : [];
  });
}

function clock(time: string): string {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? "am" : "pm"}`;
}

function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function itinerary(option: Option) {
  return option.stops
    .map((stop) => `${clock(stop.time)} ${stop.name.toLowerCase()} at ${stop.place}`)
    .join(", then ");
}

export function describeChoice(option: Option) {
  const date = dateLabel.format(new Date(option.date));
  if (option.stops.length > 1) {
    return `${date}, ${itinerary(option)}. About ${dollars(estimatedTotal(option))} for two before tip, ${dollars(option.lateFeeCents)} to cancel late`;
  }
  return `${option.title} on ${date} at ${clock(option.start)}`;
}

export function recommend([pick, ...others]: readonly Option[], preference: string): string {
  if (!pick)
    return `No upcoming matches for “${preference}” in this sample week. Try “Show all” or “Next week”.`;
  const total = dollars(estimatedTotal(pick));
  const lateFee = dollars(pick.lateFeeCents);
  if (pick.stops.length === 1) {
    const times = others.map((o) => `${weekdays[new Date(o.date).getUTCDay()]} at ${clock(o.start)}`);
    return [
      `I’d pick ${describeChoice(pick)}. ${pick.reason}`,
      times.length ? `Also open: ${times.join(" · ")}.` : "",
      `${total} before tip. Cancel less than 24 hours ahead and the fee is ${lateFee}.`,
      times.length ? "Which time works for you?" : "Does that time work?",
    ]
      .filter(Boolean)
      .join("\n");
  }
  const activity = (stop: Stop) => `${clock(stop.time)} ${stop.name.toLowerCase()}`;
  return [
    `For ${dateLabel.format(new Date(pick.date))}, I’d pick ${itinerary(pick)}. ${pick.reason}`,
    `About ${total} for two including dinner, before tip. ${pick.terms}`,
    ...others.map(
      (o) =>
        `• ${o.stops.map(activity).join(" → ")} · about ${dollars(estimatedTotal(o))}, ${dollars(o.lateFeeCents)} late fee`
    ),
    others.length ? "Which sounds best?" : "Does that work for you?",
  ].join("\n");
}

export function parseRequest(text: string) {
  const input = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\s.!?,…]+$/, "")
    .replace(/^(?:(?:could|can|would) you )?(?:please )?/, "")
    .replace(/,? please$/, "")
    .replace(/^(?:i (?:want|need)|i['’]d like|(?:can|could) i get) /, "");
  const phrase = input.replace(/(?:^| )(?:for )?next week$/, "");
  const topic = phrase.replace(/^(?:find|show|get|suggest|plan)(?: me| us)? /, "").replace(/^a /, "");
  const cut = /^hair ?cut(?: (?:options|slots|appointment))?(?: (.+))?$/.exec(topic);
  const date =
    topic === "date night" ||
    /^(?:next )?friday (?:date night|dinner)$/.test(topic) ||
    /^(?:date night|dinner) (?:for |on )?(?:next )?friday$/.test(topic);
  const kind: Kind | undefined = cut ? "haircut" : date ? "date-night" : undefined;
  const detail = cut?.[1] ?? (kind || (!phrase && input) ? "all" : phrase);
  const filter = detail.replace(/^(?:for )?next week /, "");
  const nextWeek = phrase !== input || filter !== detail || (date && topic.includes("next friday"));
  return { kind, filter, nextWeek };
}

type Filter = { preference: string; keep: (option: Option) => boolean };

function timeFilter(key: string): Filter | undefined {
  if (/^(?:mornings?|in the morning|before noon)$/.test(key)) {
    return { preference: "Mornings only", keep: (o) => o.start < "12:00" };
  }
  if (/^(?:afternoons?|in the afternoon)$/.test(key)) {
    return { preference: "Afternoon", keep: (o) => o.start >= "12:00" && o.start < "18:00" };
  }
  const after = /^after (?:(1[0-2]|[1-9]|three)(?::00)? ?p\.?m|(1[2-9]|2[0-3]):00)$/.exec(key);
  if (!after) return;
  const hour = after[2] ? Number(after[2]) : 12 + (after[1] === "three" ? 3 : Number(after[1]) % 12);
  return { preference: `After ${hour % 12 || 12} pm`, keep: (o) => minutes(o.start) > hour * 60 };
}

function filterFor(kind: Kind, input: string): Filter | undefined {
  const key = input
    .replace(/^(?:show(?: me)?|how about|what about|i prefer|switch to|let['’]s try) /, "")
    .replace(/^(?:just|only) /, "")
    .replace(/ (?:only|instead)$/, "")
    .replace(/ (?:slots|options|times)$/, "");
  if (/^(?:all|everything|clear filters?|reset)$/.test(key)) {
    return { preference: kind === "haircut" ? "All times" : "All activities", keep: () => true };
  }
  if (kind === "date-night") {
    if (/^(?:(?:rock )?climbing|bouldering)$/.test(key))
      return { preference: "Climbing", keep: (o) => o.id === "climbing" };
    if (/^sauna(?: (?:and |& )?cold plunge|\/cold plunge)?$|^make it a sauna night$/.test(key)) {
      return { preference: "Sauna", keep: (o) => o.id === "sauna" };
    }
    if (/^(?:couple['’]?s )?massages?$/.test(key))
      return { preference: "Massage", keep: (o) => o.id === "massage" };
    return;
  }
  const [day, ...rest] = key
    .replace(/^on /, "")
    .replace(/^thurs\b/, "thu")
    .replace(/^tues\b/, "tue")
    .split(" ");
  const index = weekdays.findIndex(
    (name) => name.toLowerCase() === day || name.slice(0, 3).toLowerCase() === day
  );
  if (index < 0) return timeFilter(key);
  const time = timeFilter(rest.join(" "));
  if (rest.length && !time) return;
  return {
    preference: weekdays[index] + (time ? ` ${time.preference.toLowerCase()}` : ""),
    keep: (o) => new Date(o.date).getUTCDay() === index && (!time || time.keep(o)),
  };
}

export function propose(
  id: string,
  current: Artifact | null,
  text: string,
  now: Date
): Artifact | { error: string } {
  if (current && current.id !== id) return { error: "Which request did you want to change?" };
  if (current && current.outcome.kind !== "open")
    return { error: "That’s already closed. Say “reopen it” to see the options again." };
  const request = parseRequest(text);
  const kind = current?.kind ?? request.kind;
  if (!kind) return { error: "Try “Find a haircut next week” or “Plan a Friday date night”." };
  if (request.kind && request.kind !== kind) return { error: "Start a new plan for a different request." };
  const filter = filterFor(kind, request.filter);
  if (!filter)
    return {
      error:
        kind === "haircut"
          ? "Try “Mornings only”, “After 3 pm”, “Thursday afternoon” or “Show all”."
          : "For Friday night, try “Climbing”, “Sauna”, “Massage” or “Show all”.",
    };

  // “Friday” means the nearest reachable Friday. Refinements keep the offered week.
  const { thisWeek, nextWeek } = weekStarts(now);
  const initial = kind === "date-night" ? thisWeek : nextWeek;
  let weekOf = request.nextWeek
    ? nextWeek
    : current && current.weekOf >= thisWeek
      ? current.weekOf
      : initial;
  let available = offers(kind, weekOf, now);
  // A filter with no matches doesn't expire a week that still has other openings.
  if (!available.length && weekOf === thisWeek) {
    weekOf = nextWeek;
    available = offers(kind, weekOf, now);
  }
  const options = available.filter(filter.keep);
  return {
    id,
    kind,
    weekOf,
    revision: (current?.revision ?? 0) + 1,
    updatedAt: now.toISOString(),
    title: kind === "haircut" ? "Haircut options" : "Friday date night",
    preference: filter.preference,
    options,
    reply: recommend(options, filter.preference),
    outcome: { kind: "open" },
  };
}
