import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { propose } from "../agent/lib/planner.ts";
import { estimatedTotal, isUpcoming } from "../agent/lib/artifact.ts";
import { imessagePairing } from "../agent/lib/pairing.ts";

if (process.env.VERCEL || process.env.VERCEL_ENV) throw new Error("Run this check locally only.");
const dir = mkdtempSync(join(tmpdir(), "podge-check-"));
after(() => rmSync(dir, { recursive: true, force: true }));
process.env.PODGE_DATA_DIR = dir;
process.env.PODGE_LOCAL_DEMO = "1";
delete process.env.DATABASE_URL;
const { applyChange, visiblePlan } = await import("../agent/lib/workspace.ts");
const { readArtifact, listArtifacts } = await import("../agent/lib/store.ts");
const { respondToText } = await import("../agent/lib/conversation.ts");
const { replyInThread } = await import("../agent/lib/thread.ts");

const request = (text) => ({ kind: "request", text });
const haircut = request("Find a haircut next week");

test("only a fresh text from the paired sender in the paired iMessage conversation is accepted", () => {
  const settings = {
    VERCEL_ENV: "production",
    PODGE_OWNER_SUBJECT: "test-owner",
    PODGE_LINQ_CONNECTOR: "linq/sample",
    PODGE_IMESSAGE_ENABLED: "1",
    PODGE_IMESSAGE_CHAT_ID: "sample",
    PODGE_IMESSAGE_SENDER_ID: "sender",
  };
  assert.equal(imessagePairing({}), null);
  for (const key of Object.keys(settings)) assert.equal(imessagePairing({ ...settings, [key]: "" }), null);
  assert.equal(imessagePairing({ ...settings, VERCEL_ENV: "preview" }), null);
  const { onMessage } = imessagePairing(settings);
  const thread = { id: "linq:sample", isDM: true };
  const raw = {
    id: "incoming",
    service: "iMessage",
    direction: "inbound",
    chat: { id: "sample", is_group: false },
    sender_handle: { id: "sender", is_me: false },
    parts: [{ type: "text", value: "Thursday works" }],
  };
  const message = {
    author: { userId: "sender", isBot: false, isMe: false },
    attachments: [],
    id: raw.id,
    text: raw.parts[0].value,
    threadId: thread.id,
    raw,
  };
  const valid = onMessage({ thread }, message);
  assert.equal(valid.auth.principalId, "passport:test-owner");
  assert.equal(valid.auth.attributes.messageId, raw.id);
  assert.equal(onMessage({ thread: { ...thread, isDM: false } }, message), null);
  for (const change of [
    { threadId: "linq:elsewhere" },
    { author: { ...message.author, userId: "other" } },
    { author: { ...message.author, isBot: true } },
    { attachments: [{}] },
    { text: "Skip it" },
  ])
    assert.equal(onMessage({ thread }, { ...message, ...change }), null);
  for (const change of [
    { direction: "outbound" },
    { service: "SMS" },
    { id: "other" },
    { chat: { ...raw.chat, is_group: true } },
    { chat: { ...raw.chat, id: "elsewhere" } },
    { sender_handle: { ...raw.sender_handle, id: "other" } },
    { parts: [{ type: "reaction" }] },
    { reconciled_at: "2026-12-20T12:00:00Z" },
    { reply_to: { message_id: "earlier" } },
  ])
    assert.equal(onMessage({ thread }, { ...message, raw: { ...raw, ...change } }), null);
});

test("a search is not consent, and a short yes belongs only to the immediately preceding offer", async () => {
  const owner = "sample-texts";
  const send = (last, text, search) => respondToText(owner, last?.focus ?? null, text, search);
  const options = await send(null, "I need a trim", haircut.text);
  const id = options.focus.id;
  const ambiguous = await send(options, "yes", "Thursday at 4:15 works");
  assert.match(ambiguous.reply, /which haircut/i);
  assert.equal((await readArtifact(owner, id)).revision, 1);
  const thursday = await send(ambiguous, "Thursday");
  const explanation = await send(thursday, "What is the sample rule?");
  const uncertain = await send(explanation, "yes");
  assert.match(uncertain.reply, /which haircut/i);
  assert.equal((await readArtifact(owner, id)).revision, 2);
  const status = await send(uncertain, "Where are we?");
  assert.match(status.reply, /4:15 pm/);
  const picked = await send(status, "yes");
  assert.match(picked.reply, /saved.+4:15 pm.+nothing was booked/i);
  const stale = await send(thursday, "Skip it");
  assert.match(stale.reply, /changed.+saved/i);
  assert.equal((await readArtifact(owner, id)).outcome.kind, "select");
  const reopened = await send(picked, "Reopen it");
  const done = await send(reopened, "I already booked it");
  assert.match(done.reply, /leave it there/);
  assert.equal(done.focus.id, id);
  assert.equal((await listArtifacts(owner)).length, 1);
  assert.equal((await readArtifact(owner, id)).outcome.kind, "decline");
});

function queuedThread(owner, state = null) {
  return async (turn, messageId, text, auth = {}) => {
    const current = {
      authenticator: "podge-imessage",
      principalType: "user",
      principalId: owner,
      attributes: { messageId },
      ...auth,
    };
    const { answer, next } = await replyInThread(state, current, turn, text);
    state = JSON.parse(JSON.stringify(next ?? state));
    return answer;
  };
}

test("restored thread ignores old requests and decisions without losing the current plan", async () => {
  const owner = randomUUID();
  const send = queuedThread(owner);
  const original = await send(1, "cut", haircut.text);
  assert.match(original.reply, /Alex at North Studio/);
  assert.deepEqual(await send(1, "cut", haircut.text), original);
  await assert.rejects(send(1, "cut", haircut.text, { principalId: "other" }), /paired owner/);
  await send(2, "drop", "Skip it");
  const dinner = await send(3, "dinner", "Plan Friday dinner next week");
  const sauna = await send(4, "sauna", "Make it a sauna night");
  assert.equal(sauna.focus.id, dinner.focus.id);
  assert.match(sauna.reply, /Juniper Baths/);
  const before = await listArtifacts(owner);
  assert.equal(before.length, 2);
  assert.equal((await readArtifact(owner, original.focus.id)).outcome.kind, "decline");
  const handled = { reply: "I already handled that message. Nothing changed.", focus: null };
  await assert.rejects(send(5, "drop", "Skip it", { principalId: "other" }), /paired owner/);
  assert.deepEqual(await send(5, "drop", "Skip it"), handled);
  assert.deepEqual(await send(6, "cut", haircut.text), handled);
  assert.deepEqual(await send(7, "dinner", "Plan Friday dinner next week"), handled);
  assert.deepEqual(await send(8, "sauna", "Make it a sauna night"), handled);
  assert.match((await send(9, "uncertain", "yes")).reply, /which pairing/i);
  assert.deepEqual(await listArtifacts(owner), before);
  const status = await send(10, "status", "status");
  assert.equal(status.focus.id, dinner.focus.id);
  assert.match(status.reply, /Juniper Baths/);
  assert.match((await send(11, "choose", "yes")).reply, /saved/i);
  assert.equal((await readArtifact(owner, dinner.focus.id)).outcome.optionId, "sauna");
});

test("a legacy offer expires across a non-tool turn and its ID stays handled after migration", async () => {
  const owner = randomUUID();
  const options = await respondToText(owner, null, haircut.text);
  const answer = await respondToText(owner, options.focus, "Thursday");
  const send = queuedThread(owner, { owner, turn: 2, messageId: "offer", answer });
  assert.deepEqual(await send(2, "offer", "Thursday"), answer);
  // Turn 3 was ordinary chat: prepare_plan was never called.
  assert.match((await send(4, "unsure", "yes")).reply, /which haircut/i);
  assert.match((await send(5, "offer", "Thursday")).reply, /already handled/i);
  assert.equal((await readArtifact(owner, answer.focus.id)).revision, 2);
  assert.match((await send(6, "update", "status")).reply, /4:15 pm/);
  assert.match((await send(7, "confirmed", "yes")).reply, /saved.+4:15 pm/i);
});

test("the same private plan survives refinement, a rejected rule, and a stale decision", async () => {
  const id = randomUUID();
  const edit = (expectedRevision, change) => applyChange("sample-owner", { id, expectedRevision, change });
  const created = (await edit(0, haircut)).artifact;
  assert.equal(created.options.length, 4);
  assert.ok(created.options.every((option) => option.title === "Alex at North Studio"));
  assert.match(created.reply, /Tuesday.*Wednesday.*Friday/);
  assert.equal(await readArtifact("another-owner", id), null);
  assert.equal((await edit(0, haircut)).status, 409);
  const mornings = (await edit(1, request("Mornings"))).artifact;
  assert.ok(mornings.options.length > 0 && mornings.options.every((option) => option.start < "12:00"));
  assert.equal((await edit(2, { kind: "apply-rule" })).status, 422);
  assert.equal((await edit(2, request("Book it and pay"))).status, 422);
  assert.deepEqual(await readArtifact("sample-owner", id), mornings);
  const updated = (await edit(2, request("Show me Thursday afternoon"))).artifact;
  assert.equal(updated.id, created.id);
  assert.equal(updated.options.length, 1);
  const saved = (await edit(3, { kind: "apply-rule" })).artifact;
  assert.deepEqual(saved.outcome, { kind: "select", by: "rule", optionId: "north-alex" });
  assert.equal((await edit(3, { kind: "decline" })).status, 409);
  assert.deepEqual(await listArtifacts("sample-owner"), [saved]);
});

test("the next available Friday and an explicitly later week are different requests", () => {
  const friday = (now, text = "Plan Friday dinner") =>
    propose(randomUUID(), null, text, new Date(now)).options[0].date;
  assert.equal(friday("2027-01-04T16:00Z"), "2027-01-08");
  assert.equal(friday("2027-01-04T16:00Z", "Plan a Friday date night next week"), "2027-01-15");
  assert.equal(friday("2027-01-08T16:00Z"), "2027-01-08");
  assert.equal(friday("2027-01-09T01:00Z"), "2027-01-15");
});

test("Friday dinner after a haircut is a new request; explicit refusals stop the right job", async () => {
  for (const refusal of ["Decline this plan", "Skip Friday dinner"]) {
    const owner = randomUUID();
    const send = (last, text) => respondToText(owner, last?.focus ?? null, text);
    const offered = await send(null, haircut.text);
    const wrong = await send(offered, "Skip Friday dinner");
    assert.equal(wrong.focus.revision, 1);
    const cut = await send(wrong, "Thursday at 4:15 works");
    const unknown = await send(cut, "What about a trip?");
    assert.doesNotMatch(unknown.reply, /Alex|saved/i);
    const dinner = await send(unknown, "Plan Friday dinner");
    assert.notEqual(dinner.focus.id, cut.focus.id);
    assert.match(dinner.reply, /dinner/);
    const done = await send(dinner, refusal);
    assert.match(done.reply, /leave it there/);
    assert.equal((await readArtifact(owner, cut.focus.id)).outcome.kind, "select");
    assert.equal((await readArtifact(owner, dinner.focus.id)).outcome.kind, "decline");
  }
});

test("Friday replies include dinner for two, and only one competing decision can win", async () => {
  const id = randomUUID();
  const edit = (expectedRevision, change) => applyChange("sample-date", { id, expectedRevision, change });
  const original = (await edit(0, request("Plan a Friday date night next week"))).artifact;
  assert.deepEqual(original.options.map(estimatedTotal), [11300, 14400, 26500]);
  assert.match(original.reply, /\$113[\s\S]*\$144[\s\S]*\$265/);
  const updated = (await edit(1, request("Make it a sauna night"))).artifact;
  assert.match(updated.reply, /\$144\b/);
  assert.deepEqual(
    updated.options.map((option) => option.id),
    ["sauna"]
  );
  const attempts = await Promise.all([
    edit(2, { kind: "select", optionId: "sauna" }),
    edit(2, { kind: "decline" }),
  ]);
  assert.deepEqual(attempts.map((attempt) => attempt.status ?? 200).sort(), [200, 409]);
  assert.deepEqual(
    await readArtifact("sample-date", id),
    attempts.find((attempt) => attempt.artifact).artifact
  );
});

test("an expired week refreshes without replacing the artifact or offering elapsed slots", () => {
  const id = randomUUID();
  const first = propose(id, null, haircut.text, new Date("2026-12-20T20:00Z"));
  // 4:15 pm CT, 12 minutes away: a 4:10 pm request cannot get there in time.
  const lastMinute = visiblePlan(first, new Date("2026-12-24T22:10Z"));
  assert.deepEqual(
    lastMinute.options.map((slot) => slot.date),
    ["2026-12-25"]
  );
  const later = new Date("2027-01-02T22:30Z");
  const expired = visiblePlan(first, later);
  assert.equal(expired.revision, first.revision);
  assert.deepEqual(expired.options, []);
  assert.doesNotMatch(expired.reply, /4:15/);
  const next = propose(id, first, haircut.text, later);
  assert.equal(next.id, id);
  assert.equal(next.weekOf, "2027-01-04");
  assert.ok(next.options.length && next.options.every((option) => isUpcoming(option, later)));
});

const threadModule = new URL("../agent/lib/thread.ts", import.meta.url).href;
const storeModule = new URL("../agent/lib/store.ts", import.meta.url).href;

function runFresh(dataDir, payload) {
  const script = `
    import { readFileSync } from "node:fs";
    const input = JSON.parse(readFileSync(0, "utf8"));
    const { replyInThread } = await import(${JSON.stringify(threadModule)});
    const { listArtifacts } = await import(${JSON.stringify(storeModule)});
    if (input.op === "list") {
      process.stdout.write(JSON.stringify(await listArtifacts(input.owner)));
    } else {
      const auth = {
        authenticator: "podge-imessage",
        principalType: "user",
        principalId: input.owner,
        attributes: { messageId: input.messageId },
      };
      try {
        const result = await replyInThread(input.last, auth, input.turn, input.text);
        process.stdout.write(JSON.stringify({ ok: true, result }));
      } catch (error) {
        process.stdout.write(JSON.stringify({ ok: false, error: error.message }));
      }
    }
  `;
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    env: { PODGE_DATA_DIR: dataDir, PODGE_LOCAL_DEMO: "1" },
  });
  return JSON.parse(out);
}

test("retry in a fresh process after losing Eve checkpoint recovers reply, focus, and owner isolation", (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), "podge-restart-"));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const reply = (last, owner, messageId, turn, text) => {
    const res = runFresh(dataDir, { op: "reply", last, owner, messageId, turn, text });
    assert.equal(res.ok, true, res.error);
    return res.result;
  };
  const list = (owner) => runFresh(dataDir, { op: "list", owner });

  const owner = `restart-${randomUUID()}`;
  const other = `other-${randomUUID()}`;

  // 1. Initial haircut request commits, then Eve checkpoint is lost and retried in a fresh process.
  const first = reply(null, owner, "msg-cut", 1, haircut.text);
  assert.match(first.answer.reply, /Alex at North Studio/);
  assert.equal(first.answer.focus.revision, 1);

  const retryFirst = reply(null, owner, "msg-cut", 1, haircut.text);
  assert.deepEqual(retryFirst.answer, first.answer);
  const afterFirst = list(owner);
  assert.equal(afterFirst.length, 1);
  assert.equal(afterFirst[0].id, first.answer.focus.id);
  assert.equal(afterFirst[0].revision, 1);

  // 2. Explicit selection commits, then Eve checkpoint is lost and retried in a fresh process.
  const beforePick = retryFirst.next;
  assert.ok(beforePick);
  const picked = reply(beforePick, owner, "msg-pick", 2, "Thursday at 4:15 works");
  assert.match(picked.answer.reply, /saved.+4:15 pm.+nothing was booked/i);
  assert.equal(picked.answer.focus.id, first.answer.focus.id);
  assert.equal(picked.answer.focus.revision, 2);

  const retryPicked = reply(beforePick, owner, "msg-pick", 2, "Thursday at 4:15 works");
  assert.deepEqual(retryPicked.answer, picked.answer);
  const afterPicked = list(owner);
  assert.equal(afterPicked.length, 1);
  assert.equal(afterPicked[0].id, first.answer.focus.id);
  assert.equal(afterPicked[0].revision, 2);
  assert.deepEqual(afterPicked[0].outcome, { kind: "select", optionId: "north-alex", by: "owner" });

  // 3. Later status still shows saved, not booked, with no extra revision.
  const beforeStatus = retryPicked.next;
  assert.ok(beforeStatus);
  const status = reply(beforeStatus, owner, "msg-status", 3, "status");
  assert.equal(status.answer.focus.id, first.answer.focus.id);
  assert.equal(status.answer.focus.revision, 2);
  assert.match(status.answer.reply, /saved.+4:15 pm.+nothing was booked/i);
  assert.equal(list(owner).length, 1);

  // 4. Owner separation: another owner reusing the same message ID/turn gets their own artifact and cannot use owner's thread.
  const otherFirst = reply(null, other, "msg-cut", 1, haircut.text);
  assert.notEqual(otherFirst.answer.focus.id, first.answer.focus.id);
  assert.equal(list(other).length, 1);
  assert.equal(list(owner).length, 1);
  assert.equal(list(owner)[0].revision, 2);
  const crossOwner = runFresh(dataDir, {
    op: "reply",
    last: beforePick,
    owner: other,
    messageId: "msg-pick",
    turn: 2,
    text: "Thursday at 4:15 works",
  });
  assert.equal(crossOwner.ok, false);
  assert.match(crossOwner.error, /paired owner/);
});

const ownerAuth = (owner, messageId) => ({
  authenticator: "podge-imessage",
  principalType: "user",
  principalId: owner,
  attributes: { messageId },
});

test("retrying a checkpointed status turn after expiry does not replay expired time or offeredId", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-20T18:00Z") });
  const owner = `expired-status-${randomUUID()}`;
  const first = await replyInThread(null, ownerAuth(owner, "cut"), 1, haircut.text);
  const thursday = await replyInThread(first.next, ownerAuth(owner, "thu"), 2, "Thursday");
  const status = await replyInThread(thursday.next, ownerAuth(owner, "st"), 3, "status");
  assert.match(status.answer.reply, /4:15 pm/);
  assert.equal(status.answer.focus.offeredId, "north-alex");

  t.mock.timers.setTime(Date.parse("2026-12-24T22:10Z"));
  const retry = await replyInThread(status.next, ownerAuth(owner, "st"), 3, "status");
  assert.doesNotMatch(retry.answer.reply, /4:15/);
  assert.equal(retry.answer.focus?.offeredId, undefined);
});

test("retrying a first request with null checkpoint after partial expiry preserves plan and shows remaining slot", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-20T18:00Z") });
  const owner = `partial-expiry-${randomUUID()}`;
  const first = await replyInThread(null, ownerAuth(owner, "cut"), 1, haircut.text);
  const { id, revision } = first.answer.focus;
  assert.equal(revision, 1);

  t.mock.timers.setTime(Date.parse("2026-12-24T22:10Z"));
  const retry = await replyInThread(null, ownerAuth(owner, "cut"), 1, haircut.text);
  assert.equal(retry.next?.answer.focus?.id, id);
  assert.equal(retry.next?.answer.focus?.revision, revision);
  assert.equal(retry.answer.focus?.id, id);
  assert.equal(retry.answer.focus?.revision, revision);
  assert.match(retry.answer.reply, /Fri.*10:30/i);
  assert.doesNotMatch(retry.answer.reply, /Thu/i);

  const status = await replyInThread(retry.next, ownerAuth(owner, "st"), 2, "status");
  assert.equal(status.answer.focus?.id, id);
  assert.equal(status.answer.focus?.revision, revision);
  assert.match(status.answer.reply, /Fri.*10:30/i);
  assert.doesNotMatch(status.answer.reply, /Thu/i);
  const stored = await listArtifacts(owner);
  assert.equal(stored.length, 1);
  assert.equal(stored[0].id, id);
  assert.equal(stored[0].revision, revision);
});
