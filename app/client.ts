"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import { artifactSchema } from "../agent/lib/artifact";

const endpoint = "/eve/v1/podge/artifacts";
const library = z.object({ artifacts: z.array(artifactSchema) }).transform((body) => body.artifacts);
const single = z.object({ artifact: artifactSchema }).transform((body) => body.artifact);
const failure = z.object({ error: z.string() });
const unavailable = "Podge couldn’t load the latest details. Check your connection and try again.";

type Result<T> =
  | { data: T; error?: never }
  | { data?: never; error: { message: string; status?: number } };

function useReader<T>(url: string, schema: z.ZodType<T>) {
  const [result, setResult] = useState<Result<T>>();
  const active = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setResult((previous) => (previous?.error ? undefined : previous));
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: { "x-podge-client": "web" },
        cache: "no-store",
        signal,
      });
      const body: unknown = await response.json().catch(() => null);
      if (signal.aborted) return;
      if (response.ok) {
        setResult({ data: schema.parse(body) });
      } else {
        const problem = failure.safeParse(body);
        const message = problem.success ? problem.data.error : unavailable;
        setResult({ error: { status: response.status, message } });
      }
    } catch {
      if (!signal.aborted) setResult({ error: { message: unavailable } });
    }
  }, [url, schema]);

  useEffect(() => {
    // Coalesce focus and visibility events, including the first owner-cookie bootstrap.
    let frame = 0;
    const refresh = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden) frame = requestAnimationFrame(load);
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelAnimationFrame(frame);
      active.current?.abort();
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  return { data: result?.data, error: result?.error, retry: load };
}

export function useLibrary() {
  return useReader(endpoint, library);
}

export function useArtifact(id: string) {
  return useReader(`${endpoint}/${encodeURIComponent(id)}`, single);
}
