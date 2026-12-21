import { eveChannel } from "eve/channels/eve";

// Keep liveness, but do not expose arbitrary model sessions or default tools.
// Mobile links use the read-only artifact routes. Conversations use the paired channel.
export default eveChannel({ auth: async () => null });
