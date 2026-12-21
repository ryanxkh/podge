import type { LinqChannelConfig } from "eve/channels/linq";
import { z } from "zod";

const id = z.string().regex(/^\S+$/);
const settings = z.object({
  VERCEL_ENV: z.literal("production"),
  PODGE_IMESSAGE_ENABLED: z.literal("1"),
  PODGE_OWNER_SUBJECT: id,
  PODGE_LINQ_CONNECTOR: z.string().regex(/^linq\/[^\s/]+$/),
  PODGE_IMESSAGE_SENDER_ID: id,
  PODGE_IMESSAGE_CHAT_ID: z.string().regex(/^[^\s:]+$/),
});

export function imessagePairing(env: NodeJS.ProcessEnv) {
  const config = settings.safeParse(env);
  if (!config.success) return null;
  const { PODGE_IMESSAGE_CHAT_ID: chat, PODGE_IMESSAGE_SENDER_ID: sender } = config.data;

  // Pin the bare Linq chat and handle IDs. Only the Chat SDK thread adds `linq:`.
  const threadId = `linq:${chat}`;
  const inbound = z.object({
    id,
    direction: z.literal("inbound"),
    service: z.literal("iMessage"),
    // Recovered history and replies quoting a different offer are not fresh decisions.
    reconciled_at: z.never().optional(),
    reply_to: z.null().optional(),
    chat: z.object({ id: z.literal(chat), is_group: z.literal(false) }),
    sender_handle: z.object({ id: z.literal(sender), is_me: z.literal(false) }),
    parts: z.tuple([z.object({ type: z.literal("text"), value: z.string() })]),
  });

  const onMessage: NonNullable<LinqChannelConfig["onMessage"]> = ({ thread }, message) => {
    const { author } = message;
    if (thread.isDM !== true || thread.id !== threadId || message.threadId !== threadId) return null;
    if (author.userId !== sender || author.isBot !== false || author.isMe !== false || author.isSystem)
      return null;
    if (!message.text.trim() || message.attachments.length !== 0) return null;
    const raw = inbound.safeParse(message.raw);
    if (
      !raw.success ||
      raw.data.id !== message.id ||
      raw.data.parts[0].value.trim() !== message.text.trim()
    ) {
      return null;
    }

    return {
      auth: {
        authenticator: "podge-imessage",
        principalType: "user",
        principalId: `passport:${config.data.PODGE_OWNER_SUBJECT}`,
        attributes: { messageId: message.id },
      },
    };
  };
  return { connector: config.data.PODGE_LINQ_CONNECTOR, onMessage };
}
