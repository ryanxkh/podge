import { createHash, randomUUID } from "node:crypto";
import { githubConfig, readCookie } from "./github.ts";
import { localDemo } from "./mode.ts";

const cookie = "podge_demo";

// A local browser owns only its own sample plans. A plan URL never grants access.
export function newDemoCookie() {
  return `${cookie}=${randomUUID()}; HttpOnly; SameSite=Strict; Path=/eve/v1/podge; Max-Age=2592000`;
}

export async function getOwner(request: Request) {
  if (localDemo) {
    const token = request.headers
      .get("cookie")
      ?.split(/;\s*/)
      .find((field) => field.startsWith(`${cookie}=`))
      ?.slice(cookie.length + 1);
    if (!token || !/^[0-9a-f-]{36}$/.test(token)) return null;
    return `local:${createHash("sha256").update(token).digest("hex")}`;
  }

  const github = githubConfig(process.env, request);
  if (github !== undefined) {
    return github && (await readCookie(request, github, "session")) ? github.principal : null;
  }

  const token = request.headers.get("x-vercel-oidc-passport-token");
  const ownerId = process.env.PODGE_TEAM_ID;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const subject = process.env.PODGE_OWNER_SUBJECT;
  if (!token || !ownerId || !projectId || !subject || process.env.VERCEL_ENV !== "production") return null;
  const { verifyIdentity } = await import("@vercel/passport");
  const identity = await verifyIdentity(token, { ownerId, projectId, environment: "production" }).catch(
    () => null
  );
  if (!identity?.verified || identity.subject !== subject) return null;
  return `passport:${identity.subject}`;
}
