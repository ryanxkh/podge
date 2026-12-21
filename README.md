# Podge

Podge is a personal assistant for one iMessage thread. Ask, correct, decide and get the result in the conversation. Most texts should produce just a useful answer. When something is worth revisiting, Podge also saves a private artifact. The website is a reader, not a place to plan.

## Current scope

This is a local rehearsal with fictional calendar windows and prices. It doesn't access Messages, send texts, contact businesses, book anything or run a paid model. There is no connected number. A saved selection isn't a reservation.

With Node 26 and `npm ci --ignore-scripts`:

- `npm run factory:thread` exercises a multi-turn Eve session without opening the website. A disposable test agent uses Eve’s [fixture model](https://eve.dev/docs/evals) and a synthetic, already-paired sender. The actual tool, owner-scoped storage and revision checks run. The fixture tests the conversation logic, not natural-language model quality or iMessage delivery.
- To try a different exchange, pass fictional messages as separate arguments: `npm run factory:thread -- 'Find a haircut next week' 'Only mornings' 'Tuesday at 9:30 works' 'Plan Friday dinner' 'Skip Friday dinner'`. This is a local factory check, not an owner-facing chat app. Don't use real messages.
- `npm run factory:check` checks for unverified [factory assignments](factory/README.md), then runs type checking and the focused privacy, timing and decision checks. It doesn't need a model or an fx installation to test a clean checkout. `npm run build` builds the app and agent.
- `npm run dev -- --port 3047` serves the optional [artifact reader](http://127.0.0.1:3047/artifacts) on this Mac. A new browser starts empty. Existing local sample plans are private to their original browser cookie. The rehearsal uses a separate temporary database, not this library.

## What goes where

`agent/instructions.md` defines the conversational behavior. `agent/tools/prepare_plan.ts` keeps the current offer in Eve session state, not in a browser. `agent/lib/conversation.ts` handles replies against the actual owner's saved plan. The model can normalize a search, not choose an owner, select an offer or fabricate authorization. The sample rule is only a demonstration. A future real-world action needs its own execution, consent and reconciliation checks.

`agent/channels/podge.ts` only reads artifacts. The link itself grants no access. The [mobile reader](app/) supports search, review and download. Hosted reads require an exact verified Passport owner in production with `PODGE_TEAM_ID`, `VERCEL_PROJECT_ID` and `PODGE_OWNER_SUBJECT`. Set `PODGE_ORIGIN` to the exact HTTPS origin for optional links. Durable storage uses `DATABASE_URL`. Apply the full [Postgres schema](db/schema.sql) before using this version, including `podge_plan_writes` on existing databases. No provisioning or migration runs automatically. The [restart check](factory/P04.md) covers new plan writes only. Older writes have no recovery receipt.

## Before a live pilot

The intended delivery path is [Eve's Linq channel](https://eve.dev/docs/channels/linq) through [Vercel Connect](https://vercel.com/docs/connect/frameworks/eve). This would be a separate conversation with Podge, not access to existing threads. Keep it off until project ownership, pairing, cost, retention and permissions have been confirmed. Use synthetic messages for the first hosted check. No production deployment or service activation is part of a factory check.

[The channel](agent/channels/linq.ts) is off by default. [Pairing](agent/lib/pairing.ts) requires production, `PODGE_IMESSAGE_ENABLED=1`, a `PODGE_LINQ_CONNECTOR` of the form `linq/<name>`, the verified `PODGE_OWNER_SUBJECT`, and the provider’s bare `PODGE_IMESSAGE_SENDER_ID` and `PODGE_IMESSAGE_CHAT_ID`. These IDs aren't phone numbers. The same subject owns the reader. Setting variables does not provision or verify a number. Before enabling it, check the provider’s event shape with an approved test sender, verify webhook delivery, and confirm that the binding rejects other senders and chats. Only unquoted, single-part iMessage texts are in scope for the rehearsal.

See [how the factory works](factory/README.md) and the [interruption and redelivery checks](factory/P03.md). The default rehearsal repeats one provider message ID; custom runs treat each argument as a new delivery, even if the words match.
