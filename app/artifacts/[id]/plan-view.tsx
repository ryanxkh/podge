"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Clock3, Download, Route } from "lucide-react";
import type { Artifact, Option } from "../../../agent/lib/artifact";
import { useArtifact } from "../../client";
import { LoadError, SignOut, Status } from "../../components";
import { cover, exportPlan, formatDay, formatTime, isPick, price, summaryOf } from "../../format";

function Schedule({ options, recommended }: { options: Option[]; recommended: boolean }) {
  const [first] = options;
  return (
    <article className="schedule">
      <div className="item-title">
        <h3>{first.title}</h3>
        <strong className="price">{price(first)}</strong>
      </div>
      <ul className="times">
        {options.map((option, index) => (
          <li key={option.id}>
            <time dateTime={`${option.date}T${option.start}`}>
              {formatDay(option.date)} · {formatTime(option.start)}
            </time>
            {recommended && index === 0 && <span className="tag">Top pick</span>}
            <p>{option.reason}</p>
          </li>
        ))}
      </ul>
      {first.stops.length > 1 && (
        <ol className="itinerary">
          {first.stops.map((stop) => (
            <li key={stop.time}>
              <time dateTime={stop.time}>{formatTime(stop.time)}</time>
              <div>
                <strong>{stop.name}</strong> · {stop.place}
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="timing">
        <span>
          <Clock3 size={14} /> {first.durationMinutes} min
        </span>
        <span>
          <Route size={14} /> {first.travelMinutes} min travel
        </span>
      </p>
      <div className="terms">
        <p>{first.priceNote}</p>
        <p>{first.terms}</p>
      </div>
    </article>
  );
}

function Schedules({ plan }: { plan: Artifact }) {
  const outcome = plan.outcome.kind;
  const options = outcome === "select" ? plan.options.filter((item) => isPick(plan, item)) : plan.options;
  const [first] = options;
  if (!first) return null;

  // Show the cost and cancellation policy once when only the appointment time varies.
  const sameService =
    plan.kind === "haircut" &&
    options.every(
      (item) =>
        item.stops.length === 1 &&
        item.title === first.title &&
        item.priceCents === first.priceCents &&
        item.priceNote === first.priceNote &&
        item.terms === first.terms &&
        item.travelMinutes === first.travelMinutes &&
        item.durationMinutes === first.durationMinutes
    );
  const groups = sameService ? [options] : options.map((option) => [option]);
  return (
    <section className="options">
      <div className="row">
        <h2>
          {outcome === "open" ? plan.preference : outcome === "select" ? "Selected option" : "Declined options"}
        </h2>
        <span>Nothing booked</span>
      </div>
      <div className="option-grid">
        {groups.map((group, index) => (
          <Schedule key={group[0].id} options={group} recommended={outcome === "open" && index === 0} />
        ))}
      </div>
    </section>
  );
}

export function PlanView({ id }: { id: string }) {
  const { data: plan, error, retry, signIn, signOut } = useArtifact(id);
  return (
    <div className="detail">
      <div className="row tools">
        <Link href="/artifacts" className="text-link">
          <ArrowLeft size={15} /> All artifacts
        </Link>
        {plan && (
          <a className="text-link" href={exportPlan(plan)} download={`podge-${plan.kind}-${plan.weekOf}.md`}>
            <Download size={15} /> Download
          </a>
        )}
      </div>
      {error?.status === 404 ? (
        <section className="empty">
          <h1>Artifact not found</h1>
          <p>This artifact isn’t in your library.</p>
        </section>
      ) : error ? (
        <LoadError message={error.message} retry={retry} signIn={signIn} id={id} />
      ) : !plan ? (
        <div className="skeleton tall" role="status">
          <span className="sr-only">Loading artifact…</span>
        </div>
      ) : (
        <>
          <div className="plan-intro">
            <Image src={cover(plan.kind)} alt="" width={480} height={180} unoptimized preload />
            <div>
              <div className="meta">
                <Status plan={plan} /> Revision {plan.revision}
              </div>
              <h1>{plan.title}</h1>
              <p>Week of {formatDay(plan.weekOf)} · Central time</p>
            </div>
          </div>
          <section className="summary">
            <h2>Summary</h2>
            <p>{summaryOf(plan)}</p>
          </section>
          <Schedules plan={plan} />
        </>
      )}
      {signOut && <SignOut />}
    </div>
  );
}
