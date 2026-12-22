"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Layers2, Search } from "lucide-react";
import type { Artifact } from "../agent/lib/artifact";
import { notifyLogout, useLibrary } from "./client";
import { cover, formatDay, formatTime, isPick, statusOf } from "./format";

export function Status({ plan }: { plan: Artifact }) {
  return <span className={`status ${plan.outcome.kind}`}>{statusOf(plan)}</span>;
}

export function SignOut() {
  const [failed, setFailed] = useState(false);
  async function logout() {
    const response = await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "x-podge-client": "web" },
      redirect: "error",
    }).catch(() => null);
    if (!response?.ok) return setFailed(true);
    notifyLogout();
    window.location.replace("/artifacts");
  }
  return (
    <div>
      <button className="text-link" type="button" onClick={logout}>Sign out</button>
      {failed && <p role="alert">Couldn’t sign out. Try again.</p>}
    </div>
  );
}

export function LoadError({ message, retry, signIn, id }: {
  message: string; retry: () => void; signIn: boolean; id?: string;
}) {
  return (
    <div className="load-error" role="alert">
      <p>{message}</p>
      {signIn ? (
        <a className="secondary" href={id ? `/api/auth/github?artifact=${encodeURIComponent(id)}` : "/api/auth/github"}>
          Sign in with GitHub
        </a>
      ) : (
        <button className="secondary" type="button" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

function ArtifactRow({ plan }: { plan: Artifact }) {
  const chosen = plan.options.find((option) => isPick(plan, option));
  return (
    <li>
      <Link href={`/artifacts/${plan.id}`}>
        <Image className="thumb" src={cover(plan.kind)} alt="" width={96} height={48} unoptimized />
        <span className="plan-name">
          <strong>{plan.title}</strong>
          <span>
            {chosen
              ? `${formatDay(chosen.date)} · ${formatTime(chosen.start)} CT`
              : `Week of ${formatDay(plan.weekOf)} · ${plan.preference}`}
          </span>
        </span>
        <Status plan={plan} />
        <ChevronRight className="chevron" size={16} />
      </Link>
    </li>
  );
}

export function ArtifactLibrary() {
  const { data: plans, error, retry, signIn, signOut } = useLibrary();
  return (
    <>
      {error ? <LoadError message={error.message} retry={retry} signIn={signIn} /> : <LibraryContents plans={plans} />}
      {signOut && <SignOut />}
    </>
  );
}

function LibraryContents({ plans }: { plans?: Artifact[] }) {
  const [search, setSearch] = useState("");
  if (!plans) {
    return (
      <div role="status" className="skeleton">
        <span className="sr-only">Loading artifacts…</span>
      </div>
    );
  }
  if (!plans.length) {
    return (
      <section className="empty">
        <Layers2 size={26} strokeWidth={1.5} />
        <h2>Nothing saved yet.</h2>
        <p>When Podge creates something worth keeping from a conversation, it will appear here.</p>
      </section>
    );
  }

  const query = search.trim().toLocaleLowerCase();
  const matches = plans.filter((plan) =>
    [
      plan.title,
      plan.preference,
      statusOf(plan),
      ...plan.options.flatMap((option) => [
        option.title,
        ...option.stops.map((stop) => `${stop.name} ${stop.place}`),
      ]),
    ].some((value) => value.toLocaleLowerCase().includes(query))
  );
  return (
    <>
      <label className="search">
        <Search size={17} />
        <span className="sr-only">Search recent artifacts</span>
        <input
          type="search"
          name="search"
          autoComplete="off"
          placeholder="Search recent artifacts…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {plans.length === 50 && <p className="muted">Showing your 50 most recently updated artifacts.</p>}
      {matches.length ? (
        <ul className="plans">
          {matches.map((plan) => (
            <ArtifactRow key={plan.id} plan={plan} />
          ))}
        </ul>
      ) : (
        <div className="empty" role="status">
          <p>No matches in your recent artifacts.</p>
          <button className="secondary" type="button" onClick={() => setSearch("")}>
            Clear search
          </button>
        </div>
      )}
    </>
  );
}
