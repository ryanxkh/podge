import { createHash, timingSafeEqual } from "node:crypto";
import type { LinqChannelConfig } from "eve/channels/linq";
import { z } from "zod";
import { githubConfig } from "./github.ts";

const id = z.string().regex(/^\S+$/);
const bareChatId = z.string().regex(/^[^\s:]+$/);
const digest = z.string().regex(/^sha256:[a-f0-9]{64}$/);
const codeFormat = /^[A-Za-z0-9_-]{32,128}$/;
const settings = z.object({
  VERCEL_ENV: z.literal("production"),
  VERCEL_TARGET_ENV: z.literal("production").optional(),
  PODGE_IMESSAGE_ENABLED: z.literal("1"),
  PODGE_IMESSAGE_OWNER_ID: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
  PODGE_LINQ_CONNECTOR: z.string().regex(/^linq\/[^\s/]+$/).optional(),
  LINQ_API_KEY: id.optional(),
  LINQ_WEBHOOK_SECRET: id.optional(),
  PODGE_IMESSAGE_SENDER_ID: z.union([digest, id.refine((s) => !s.startsWith("sha256:"))]).optional(),
  PODGE_IMESSAGE_CHAT_ID: z.union([digest, bareChatId]).optional(),
  // Generate at least 16 random bytes (32 hex characters); reject obvious placeholders.
  PODGE_IMESSAGE_PAIRING_CODE: z.string().regex(codeFormat)
    .refine((s) => new Set(s).size >= 8).optional(),
});

// Eve exposes the verified message.received data (Linq MessageEventV2), not the envelope.
const inbound = z.object({
  id,
  direction: z.literal("inbound"),
  service: z.literal("iMessage"),
  // Recovered history and replies quoting a different offer are not fresh decisions.
  reconciled_at: z.never().optional(),
  reply_to: z.null().optional(),
  chat: z.object({ id: bareChatId, is_group: z.literal(false) }),
  sender_handle: z.object({ id, is_me: z.literal(false) }),
  parts: z.tuple([z.object({ type: z.literal("text"), value: z.string() })]),
});

function principal(env: NodeJS.ProcessEnv, owner: string | undefined) {
  if (owner !== undefined) return `imessage:${owner}`;
  const github = githubConfig(env);
  if (github !== undefined) return github?.principal ?? null;
  const subject = id.safeParse(env.PODGE_OWNER_SUBJECT);
  return subject.success ? `passport:${subject.data}` : null;
}

// Discovery emits copyable pins, not phone numbers, raw Linq IDs or a reusable pairing secret.
function pin(kind: "chat" | "sender", value: string) {
  return `sha256:${createHash("sha256").update(`linq:${kind}:${value}`).digest("hex")}`;
}

function matches(expected: string, kind: "chat" | "sender", value: string) {
  return expected.startsWith("sha256:") ? expected === pin(kind, value) : expected === value;
}

export function imessagePairing(env: NodeJS.ProcessEnv) {
  const config = settings.safeParse(env);
  if (!config.success) return null;
  const {
    PODGE_IMESSAGE_OWNER_ID: owner,
    PODGE_LINQ_CONNECTOR: connector,
    LINQ_API_KEY: apiKey,
    LINQ_WEBHOOK_SECRET: signingSecret,
    PODGE_IMESSAGE_SENDER_ID: sender,
    PODGE_IMESSAGE_CHAT_ID: chat,
    PODGE_IMESSAGE_PAIRING_CODE: code,
  } = config.data;
  const credentials = connector
    ? !apiKey && !signingSecret && { connector }
    : apiKey && signingSecret && { apiKey, signingSecret };
  if (!credentials) return null;
  if (code ? sender || chat : !sender || !chat) return null;
  const principalId = principal(env, owner);
  if (!principalId) return null;

  const onMessage: NonNullable<LinqChannelConfig["onMessage"]> = ({ thread }, message) => {
    const { author } = message;
    if (thread.isDM !== true || author.isBot !== false || author.isMe !== false || author.isSystem)
      return null;
    if (!message.text.trim() || message.attachments.length !== 0) return null;
    const raw = inbound.safeParse(message.raw);
    if (!raw.success || raw.data.id !== message.id) return null;
    const senderId = raw.data.sender_handle.id;
    const chatId = raw.data.chat.id;
    const value = raw.data.parts[0].value;
    if (thread.id !== `linq:${chatId}` || message.threadId !== thread.id || author.userId !== senderId)
      return null;

    if (code) {
      const expected = Buffer.from(`pair ${code}`);
      const actual = Buffer.from(value);
      if (value === message.text && actual.length === expected.length && timingSafeEqual(actual, expected)) {
        console.info(JSON.stringify({
          PODGE_IMESSAGE_SENDER_ID: pin("sender", senderId),
          PODGE_IMESSAGE_CHAT_ID: pin("chat", chatId),
        }));
      }
      return null;
    }
    if (!sender || !chat || !matches(sender, "sender", senderId) || !matches(chat, "chat", chatId))
      return null;
    // Never send a retried discovery message to the model after the operator pins this thread.
    const text = value.trim();
    if (text !== message.text.trim() || (text.startsWith("pair ") && codeFormat.test(text.slice(5))))
      return null;
    return {
      auth: {
        authenticator: "podge-imessage",
        principalType: "user",
        principalId,
        attributes: { messageId: message.id },
      },
    };
  };
  return { ...credentials, onMessage };
}
