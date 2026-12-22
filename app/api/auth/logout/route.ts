import { clearCookie, githubConfig } from "../../../../agent/lib/github.ts";

export function POST(request: Request) {
  const config = githubConfig(process.env, request);
  const headers = new Headers({ "cache-control": "private, no-store" });
  if (!config || request.headers.get("origin") !== config.origin || request.headers.get("x-podge-client") !== "web") {
    return new Response(null, { status: 403, headers });
  }
  headers.append("set-cookie", clearCookie("flow"));
  headers.append("set-cookie", clearCookie("session"));
  return new Response(null, { status: 204, headers });
}
