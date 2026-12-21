import { connectLinqCredentials } from "@vercel/connect/eve";
import { defineChannel, POST } from "eve/channels";
import { linqChannel } from "eve/channels/linq";
import { imessagePairing } from "../lib/pairing.ts";

const pairing = imessagePairing(process.env);

export default pairing
  ? linqChannel({
      credentials: connectLinqCredentials(pairing.connector),
      turnPolicy: "queue",
      onMessage: pairing.onMessage,
    })
  : defineChannel({
      routes: [POST("/eve/v1/linq", async () => new Response(null, { status: 404 }))],
    });
