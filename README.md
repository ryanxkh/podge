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

`agent/channels/podge.ts` only reads artifacts. The link itself grants no access. The [mobile reader](app/) supports search, review and download. For production GitHub sign-in, set `PODGE_ORIGIN` to the exact HTTPS origin without a trailing slash. Register an OAuth app with that origin plus `/api/auth/github/callback`. Set `PODGE_GITHUB_OWNER_ID` to the numeric GitHub user ID, `PODGE_GITHUB_CLIENT_ID` and `PODGE_GITHUB_CLIENT_SECRET` to the app credentials, and `PODGE_SESSION_SECRET` to a random secret of at least 32 characters. Keep all settings server-side. The encrypted session lasts one hour. Partial configuration disables access. If all four GitHub and session variables are absent, Passport requires `PODGE_TEAM_ID`, `VERCEL_PROJECT_ID` and `PODGE_OWNER_SUBJECT`. Switching providers changes the owner namespace; it does not migrate records.

Durable storage uses `DATABASE_URL`. Apply the full [Postgres schema](db/schema.sql) before using this version, including `podge_plan_writes` on existing databases. No provisioning or migration runs automatically. The [restart check](factory/P04.md) covers new plan writes only. Older writes have no recovery receipt.

## Before a live pilot

[Eve’s Linq channel](https://eve.dev/docs/channels/linq) is off by default. For a separate text-only pilot, set `PODGE_IMESSAGE_ENABLED=1`, `PODGE_IMESSAGE_OWNER_ID` (a stable random ID independent of the reader), and either `PODGE_LINQ_CONNECTOR` or both `LINQ_API_KEY` and `LINQ_WEBHOOK_SECRET` in production only. Use the HTTPS webhook `/eve/v1/linq` for `message.received`. This does not grant access to existing conversations.

For [pairing](agent/lib/pairing.ts), set `PODGE_IMESSAGE_PAIRING_CODE` to 32 random bytes encoded as hex instead of sender or chat pins. Deploy, then send `pair CODE` from the owner’s direct thread. The handler logs hashed pins on an exact match without starting a model turn. The operator must verify the match, remove the code, set `PODGE_IMESSAGE_SENDER_ID` and `PODGE_IMESSAGE_CHAT_ID` to those hashes, then redeploy. Stop on ambiguous matches. Confirm costs and permissions before activation. Use fictional requests for the pilot.

See [how the factory works](factory/README.md) and the [interruption and redelivery checks](factory/P03.md). The default rehearsal repeats one provider message ID; custom runs treat each argument as a new delivery, even if the words match.
