import { createHash, randomBytes } from "node:crypto";
import { artifactId } from "../../../../agent/lib/artifact.ts";
import { githubConfig, issueCookie } from "../../../../agent/lib/github.ts";

export async function GET(request: Request) {
  const config = githubConfig(process.env, request);
  const headers = new Headers({ "cache-control": "private, no-store" });
  if (!config) return new Response(null, { status: 404, headers });

  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const artifact = artifactId.safeParse(new URL(request.url).searchParams.get("artifact"));
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.callback,
    scope: "",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  headers.set("location", authorize.href);
  headers.set("set-cookie", await issueCookie(config, "flow", { state, verifier, artifact: artifact.data }));
  return new Response(null, { status: 302, headers });
}
