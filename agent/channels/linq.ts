import { connectLinqCredentials } from "@vercel/connect/eve";
import { defineChannel, POST } from "eve/channels";
import { linqChannel } from "eve/channels/linq";
import { imessagePairing } from "../lib/pairing.ts";

const pairing = imessagePairing(process.env);

export default pairing
  ? linqChannel({
      credentials:
        pairing.connector !== undefined
          ? connectLinqCredentials(pairing.connector)
          : { apiKey: pairing.apiKey, signingSecret: pairing.signingSecret },
      turnPolicy: "queue",
      onMessage: pairing.onMessage,
    })
  : defineChannel({
      routes: [POST("/eve/v1/linq", async () => new Response(null, { status: 404 }))],
    });
