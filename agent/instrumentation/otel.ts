import { otel } from "eve/instrumentation/otel";

export default otel({
  tracePolicy({ environment, channel, principalType, audience, space }) {
    // Linq's onMessage admits only the paired sender and chat as a user.
    if (
      environment === "production" &&
      channel.kind === "channel:linq" &&
      principalType === "user" &&
      audience === "private" &&
      space?.type === "direct"
    ) {
      return { emit: true, recordInputs: true, recordOutputs: true };
    }
    return true; // Keep Eve's audience-aware defaults everywhere else.
  },
});
