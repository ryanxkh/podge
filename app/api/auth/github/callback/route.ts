import { z } from "zod";
import { artifactId } from "../../../../../agent/lib/artifact.ts";
import { clearCookie, githubConfig, issueCookie, readCookie, type GithubConfig } from "../../../../../agent/lib/github.ts";

const token = z.object({
  access_token: z.string().regex(/^\S+$/),
  scope: z.literal("").optional(),
  error: z.never().optional(),
});
const user = z.object({ id: z.int().positive() });

async function isOwner(config: GithubConfig, code: string, verifier: string) {
  const exchange = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.callback,
      code,
      code_verifier: verifier,
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!exchange.ok) return false;
  const { access_token } = token.parse(await exchange.json());
  const profile = await fetch("https://api.github.com/user", {
    headers: {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${access_token}`,
      "user-agent": "Podge",
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  return profile.ok && String(user.parse(await profile.json()).id) === config.ownerId;
}

export async function GET(request: Request) {
  const config = githubConfig(process.env, request);
  const headers = new Headers({ "cache-control": "private, no-store", "referrer-policy": "no-referrer" });
  if (!config) return new Response(null, { status: 404, headers });
  headers.append("set-cookie", clearCookie("flow"));
  const flow = await readCookie(request, config, "flow");
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  if (
    !flow || typeof flow.verifier !== "string" || params.has("error") ||
    params.getAll("state").length !== 1 || params.get("state") !== flow.state ||
    !code || params.getAll("code").length !== 1 ||
    !(await isOwner(config, code, flow.verifier).catch(() => false))
  ) {
    return new Response("Sign-in failed. Return to the library and try again with the owner account.", {
      status: 403, headers,
    });
  }

  const artifact = artifactId.safeParse(flow.artifact);
  headers.set("location", `${config.origin}/artifacts${artifact.success ? `/${artifact.data}` : ""}`);
  headers.append("set-cookie", await issueCookie(config, "session"));
  return new Response(null, { status: 303, headers });
}
