import { randomUUID } from "node:crypto";
import { localDev } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";

const replayText = "I could use a trim next week";
const replayId = "rehearsal-trim-request";

// In the disposable eval only, stand in for the paired, verified direct thread.
// In the default rehearsal, reuse one provider messageId when the original trim
// request is redelivered; keep custom rehearsal runs unique.
export default eveChannel({
  auth: localDev(),
  turnPolicy: "queue",
  onMessage(_ctx, message) {
    const text =
      typeof message === "string"
        ? message
        : message.length === 1 && message[0]?.type === "text"
          ? message[0].text
          : undefined;
    const messageId =
      !process.env.PODGE_REHEARSAL_TURNS && text?.trim() === replayText
        ? replayId
        : randomUUID();
    return {
      auth: {
        authenticator: "podge-imessage",
        principalType: "user",
        principalId: "passport:fictional-owner",
        attributes: { messageId },
      },
    };
  },
});
