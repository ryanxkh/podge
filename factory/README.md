# Podge software factory

The factory builds Podge. It is not a tool that Podge can call. The lead runs an order with local coding agents in Rex, not a background service with repo or cloud credentials.

1. **Specify.** Start with the exchange the owner should see in iMessage. Give the order an ID, an outcome that works with the browser closed, examples that must work and a list of forbidden side effects. Only require a web handoff for an explicit need such as sign-in. For an unsettled design, ask independent designers for competing approaches and have a separate reviewer challenge them. Settle the interface before anyone codes.
2. **Split.** Use the global fx `sa-routing` skill. Issue a fresh assignment with `npm run --silent factory:station -- p03-thread execute`. The second argument is required. Check the returned profile, model, ticket and source copy before dispatch. The copy excludes dependencies, research, local data and Git history. It prevents file collisions, not access outside the copy. Use only synthetic material and an approved context.
3. **Build in parallel.** Give each file one writer. Start a fresh subagent with the returned `profile` and no overrides. Put the ticket by itself on the first line of every message for that assignment, then the task, allowed paths and check. Require a successful report. Run `npm run --silent factory:route -- verify TICKET CHILD_ID` with the ID from the report. Resolve a mismatch before using any output. Inspect the files and test the result. Only the lead brings verified changes into the checkout.
4. **Review independently.** Give a non-builder a fresh copy of the integrated source and the acceptance examples. Use a separate worker for routine review and `review` for consequential architecture or privacy decisions. Check each finding against the code. Send corrections to the implementer and verify the additional calls before accepting them. A builder's report alone cannot close an order.
5. **Check the product.** Run `npm run factory:check` locally with dependencies installed. It type-checks, checks decision boundaries and runs the [conversation](P02.md) with an isolated fixture agent and disposable database. The ordinary request must finish in text without touching the site. For reader changes also walk the relevant view on a narrow screen. For framework or packaging changes also run `npm run build` on a clean source copy. Don't require a staging environment or an exhaustive suite.
6. **Hand off.** Record observations, limits and the next decision in the order. Keep raw local runs under ignored `factory/runs/` or in temporary storage. Keep private context in the local handoff, never in a published order. A passing check is not permission to commit, publish, contact people, pay, provision services or deploy.

## Model checks

The global `sa-routing` skill governs fx development, not Podge's own model. Use a standard-speed Astra Medium lead. Select a task, not a model. `execute`, `frontend` and `ui` use Neon. `integration` and `debug` use Astra High. `strategy` uses High with supplied evidence. `complex-architecture` and critical `review` use xHigh. Routine `pr-review` and `simulation-design` use read-only Neon. Keep reviewers separate from builders and do not send them the builder's reasoning.

`simple`, `refactor`, `generate-tests`, `fixtures`, `docs` and `triage` use DeepSeek Flash 1214 with just the approved synthetic excerpt in the prompt. No tools, user history or raw logs. The lead inspects returned patches and runs deterministic checks. Public information gathering is a separate `research` assignment outside the synthetic project. Never put private context in a search.

Use `--risk high` to skip directly to the appropriate Astra worker. After two failed approaches to the same acceptance check, issue a new station for the same task with `--failures 2` and the same risk. Count cumulative attempts and recheck permissions before switching models. If the route is exhausted or blocked, stop instead of falling back.

Station creation and verification need Python 3, fx and the personal `sa-routing` skill. Keep the ticket records in the originating checkout's ignored `factory/runs/routes/`. Don't copy session logs into the project. If an assignment is abandoned or a follow-up invalidates it, exclude its work and explicitly retire it with `npm run --silent factory:route -- discard TICKET`. That retains any earlier receipt for the work record but stops counting it as verified. Issue a fresh ticket for the replacement. `npm run factory:check` blocks pending, malformed or mismatched assignments and rechecks verified calls against local session records. Use the same fx home that ran the worker. Run the check in the originating checkout. A clean copy with no assignments can still test product behavior without fx, but cannot attest to work in another checkout.

## Order format

- **Outcome:** what the owner can do and where.
- **Boundaries:** what cannot happen, including data and cost limits.
- **Contract and stations:** shared inputs, outputs, ownership and integration point.
- **Routing:** lead and verified worker models, effort, speed and actual calls. Include failed work, corrections, review and coordination when measuring cost per accepted result. Use confirmed charges only.
- **Independent findings:** reproduction, decision, correction.
- **Evidence:** observed behavior, commands, what is simulated and what remains untested.
- **Next:** the smallest useful improvement, or the actual blocker.
