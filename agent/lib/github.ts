import { createHash } from "node:crypto";
import { canonicalOrigin } from "./origin.ts";

// Only an entirely absent GitHub configuration permits the legacy Passport path.
export function githubConfig(env: NodeJS.ProcessEnv, request?: Request) {
  const clientId = env.PODGE_GITHUB_CLIENT_ID;
  const clientSecret = env.PODGE_GITHUB_CLIENT_SECRET;
  const ownerId = env.PODGE_GITHUB_OWNER_ID;
  const secret = env.PODGE_SESSION_SECRET;
  if ([clientId, clientSecret, ownerId, secret].every((value) => value === undefined)) return undefined;
  const origin = canonicalOrigin(env.PODGE_ORIGIN);
  if (
    env.VERCEL_ENV !== "production" || (env.VERCEL_TARGET_ENV && env.VERCEL_TARGET_ENV !== "production") ||
    !origin || !clientId || /\s/.test(clientId) || !clientSecret || /\s/.test(clientSecret) ||
    !ownerId || !/^[1-9]\d*$/.test(ownerId) || !Number.isSafeInteger(Number(ownerId)) ||
    !secret || secret.length < 32 || /\s/.test(secret)
  ) return null;
  if (request) {
    const url = new URL(request.url);
    const host = request.headers.get("host");
    const from = request.headers.get("origin");
    if (url.origin !== origin || (host !== null && host !== url.host) || (from !== null && from !== origin)) {
      return null;
    }
  }
  return {
    origin, clientId, clientSecret, ownerId,
    principal: `github:${ownerId}`,
    callback: `${origin}/api/auth/github/callback`,
    key: createHash("sha256").update(secret).digest(),
  };
}

export type GithubConfig = NonNullable<ReturnType<typeof githubConfig>>;
const lifetime = { flow: 600, session: 3600 };
type Purpose = keyof typeof lifetime;

function cookie(purpose: Purpose, value: string) {
  const sameSite = purpose === "flow" ? "Lax" : "Strict";
  return `__Host-podge-${purpose}=${value}; Path=/; Secure; HttpOnly; SameSite=${sameSite}; Max-Age=${value ? lifetime[purpose] : 0}`;
}

export function clearCookie(purpose: Purpose) {
  return cookie(purpose, "");
}

export async function issueCookie(config: GithubConfig, purpose: Purpose, claims = {}) {
  const { EncryptJWT } = await import("jose");
  const value = await new EncryptJWT(claims)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuer(config.origin)
    .setAudience(`${config.clientId}:${purpose}`)
    .setSubject(config.principal)
    .setIssuedAt()
    .setExpirationTime(`${lifetime[purpose]}s`)
    .encrypt(config.key);
  return cookie(purpose, value);
}

export async function readCookie(request: Request, config: GithubConfig, purpose: Purpose) {
  const prefix = `__Host-podge-${purpose}=`;
  const matches = request.headers.get("cookie")?.split(/;\s*/).filter((item) => item.startsWith(prefix));
  if (matches?.length !== 1) return null;
  const { jwtDecrypt } = await import("jose");
  const result = await jwtDecrypt(matches[0].slice(prefix.length), config.key, {
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
    issuer: config.origin,
    audience: `${config.clientId}:${purpose}`,
    subject: config.principal,
    requiredClaims: ["exp"],
    maxTokenAge: lifetime[purpose],
  }).catch(() => null);
  return result?.payload ?? null;
}
