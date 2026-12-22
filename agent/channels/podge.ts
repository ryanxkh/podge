import { defineChannel, GET } from "eve/channels";
import { artifactId } from "../lib/artifact.ts";
import { githubConfig } from "../lib/github.ts";
import { localDemo } from "../lib/mode.ts";
import { getOwner, newDemoCookie } from "../lib/owner.ts";
import { listArtifacts, readArtifact } from "../lib/store.ts";
import { visiblePlan } from "../lib/workspace.ts";

const path = "/eve/v1/podge/artifacts";

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { "cache-control": "private, no-store", ...headers } });
}

const missing = () => json({ error: "This artifact isn’t in your library." }, 404);

async function read(request: Request, id?: string) {
  const site = request.headers.get("sec-fetch-site");
  if (request.headers.get("x-podge-client") !== "web" || (site && site !== "same-origin")) {
    return json({ error: "Open the private artifact library to view this." }, 403);
  }
  const response = await load(request, id);
  if (githubConfig(process.env, request)) response.headers.set("x-podge-auth", "github");
  return response;
}

async function load(request: Request, id?: string) {
  try {
    const owner = await getOwner(request);
    if (!owner) {
      if (!localDemo) return json({ error: "Sign in with the owner account to view artifacts." }, 401);
      if (id !== undefined) return missing();
      return json({ artifacts: [] }, 200, { "set-cookie": newDemoCookie() });
    }
    const now = new Date();
    if (id !== undefined) {
      if (!artifactId.safeParse(id).success) return missing();
      const plan = await readArtifact(owner, id);
      return plan ? json({ artifact: visiblePlan(plan, now) }) : missing();
    }
    const plans = await listArtifacts(owner);
    return json({ artifacts: plans.map((plan) => visiblePlan(plan, now)) });
  } catch {
    return json({ error: "Podge couldn’t load your artifacts. Try again." }, 503);
  }
}

// Only the owner's conversation creates or revises work. The web surface is a reader.
export default defineChannel({
  routes: [
    GET(path, (request) => read(request)),
    GET(`${path}/:id`, (request, { params }) => read(request, params.id)),
  ],
});
