# Learning log: Support Copilot

What I tried, what broke, what I learned, and the numbers. Newest entries on top.

---

## 2026-12-25 (Week 3): ingestion into Postgres, and the first browser check

### What I built

- Help documents are Markdown files in `api/content/help/`, one per area, one section per `##`. Each section has an id comment above it. The 37 sections are the same text as before, now in files.
- A BullMQ job per document parses the file, hashes each section, and embeds only new or changed ones. Removed sections are deleted. The index is a pgvector table, `help_chunks`, and the chat retrieves from it.
- `npm run ingest:help` queues the jobs; the worker runs in the API.

### What I checked

- An unchanged rerun rewrites nothing. Editing one sentence rewrites only that row.
- Adding a temporary document raised the count from 37 to 38. Deleting it brought the count back to 37, with no rows left for that file.
- The answer eval passes 27 of 27 against Postgres.
- The chat works in the browser.

### What broke, and what I learned

- The API wouldn't start. BullMQ needs `ioredis`, which wasn't installed. Also, `tsx` skips the type metadata Nest needs for injection, so the API has to run from the Nest build.
- The first deletion test looked like it had failed, but the enqueue step had failed silently and my script hid the error. The real cause: the Markdown parser rejected files saved with a byte-order mark, which PowerShell writes. Fixed and tested.
- BM25 and hybrid numbers moved when the file order changed, because ties were broken by position. Ties now break by chunk id. Naive RAG is unchanged.

### Next

- Staff and customer permissions. This needs a sign-in decision first.
- Real help documents, when available.

---

## 2026-12-23 (Week 3): clickable citations in the chat

### What I built

- In the chat, each `[id]` marker in an answer is a button when that section was shown to the model. Clicking it opens the answer's sections list, scrolls to that section and highlights it.
- Markers for sections that weren't shown stay as plain text, so a made-up citation never becomes a link.
- The split logic is a pure function (`splitAnswer`) with tests, so the click behaviour is the only part that needs a browser.

### Caveats

- The click behaviour hasn't been checked in a browser. The tests cover the splitting, not the scrolling or the highlight.

### Next

- Check the chat in a browser: the open window, the Stop button, and the marker clicks.
- Get the 40 new retrieval labels and the answer eval cases reviewed by someone other than me.
- Week 3–5 items still open: structure-aware chunking on the real help-center documents, hybrid search in pgvector, and BullMQ ingestion with permission filtering.

---

## 2026-12-23 (Week 3): the answer endpoint, its eval, and a help-center chat

### What I built

- `POST /api/answers` (`api/src/answers/`): retrieves the top 4 sections with naive RAG, then streams a Claude answer that cites them as `[id]`. A citation to a section that wasn't retrieved is dropped, so the UI never links to a source that isn't there.
- The corpus and embedding code moved from `evals/retrieval/` into `api/src/rag/`, so the app and the retrieval eval read the same files. The retrieval numbers didn't change.
- Angular: a round help button in the bottom-right corner opens a chat. Answers stream in, and each one has a list of the sections it used, cited ones first. Each question is sent on its own, because the endpoint is single-turn.

### Answer eval (`npm run eval:answers`, 20 cases)

Each case checks three things: the right section was retrieved, the answer cites it, and the answer states the key fact. Five cases are off-topic or unsupported questions, which should get an honest "I don't know" with no citations.

- **First version of the prompt:** refusals were unstable. Across three runs they scored 3, 1, and 3 of 4. The model sometimes said "I don't know" and then cited an unrelated section, like the mobile-startup section for a Linux-app question.
- **The fix:** one sentence in the system prompt. Cite only sections that directly support a claim, and cite nothing when declining. Refusals went to 4 of 4 in three runs.
- **A grader change, disclosed:** one correct refusal ("I can't answer that from the help center") was scored as a failure because my refusal pattern didn't recognize the wording. I widened the pattern. Scores before and after that change are not directly comparable.
- **Result now:** 20 of 20 in three runs. But one earlier run under the same prompt missed a refund-policy case, so this is a smoke test, not a precise measurement.

### Decisions

- **No relevance threshold.** The model declines off-topic questions reliably with the new prompt, so there's no evidence a retrieval cutoff would help. I'd revisit this if the eval grows and the refusals start slipping.

### Caveats

- The 40 new retrieval labels were checked by me a second time against the chunk text. Nobody else has reviewed them.
- Heading prefixes turn "SSO" into "Sso" in the sources. It's cosmetic, and fixing it would change the corpus.
- The chat window's open state hasn't been checked in a browser. I could only screenshot the closed button.

### Next

- Grow the answer eval, and get the labels reviewed by someone other than me.
- Check the open chat window in a browser.

---

## 2026-12-23 (Week 3): retriever decision on 90 questions

### Decision

Naive RAG (`Xenova/bge-small-en-v1.5`, cosine) is the retriever. Hybrid (BM25 + naive RAG, RRF k=60) stays in the eval for comparison but is not the default.

### What changed since the last entry

- Chunks now start with their heading path (e.g. `Billing > Refunds.`). Merged in PR #5. Hybrid moved from 50-question numbers to clearly ahead, which is why it looked like the winner then.
- Reranker (`Xenova/bge-reranker-base`, top 10 of hybrid) was worse on both the old and the new corpus. Dropped both times; no reranker in the code.
- Eval grown from 50 to 90 questions (q51–q90): paraphrases, single-chunk questions for all 29 chunks, and multi-chunk questions. The earlier hybrid lead did not hold on the bigger set.

### Results (90 questions, 29 chunks)

| Retriever                  | recall@1 | recall@3 | recall@5 | MRR   |
| -------------------------- | -------- | -------- | -------- | ----- |
| BM25                       | 0.699    | 0.865    | 0.926    | 0.890 |
| naive RAG (bge-small, cos) | 0.816    | 0.922    | 0.980    | 0.971 |
| hybrid (BM25 + RRF)        | 0.755    | 0.943    | 0.969    | 0.942 |

### Why naive RAG

- recall@1 and MRR decide it: they measure whether the right chunk is first, and naive RAG leads by about 6 points on recall@1 and 3 on MRR.
- The hybrid's only win is recall@3 (+0.021, about two questions out of 90), which is within noise.

### Caveats

- I wrote the corpus, the questions and all labels by hand. The 40 new labels have not been reviewed by anyone else.
- 90 questions is still a small set. The recall@1 gap is large enough to trust, but small differences elsewhere are not.
- The decision lives in this file only: nothing in the code selects a retriever yet.

---

## 2026-12-23 (Week 3): naive RAG, first measurement

### What I built

- A dense retriever in `api/evals/retrieval/score.ts`: embed the 29 chunks once, embed each question, rank by cosine similarity. It runs next to BM25 in the same report.
- Embeddings are local, so no key or cost: `@huggingface/transformers` with `Xenova/bge-small-en-v1.5` (384 dims, q8). The model downloads once and is cached. Queries get the model's retrieval instruction prefix; chunks don't.

### Results (50 questions, same labels)

| Retriever                  | recall@1 | recall@3 | recall@5 | MRR   |
| -------------------------- | -------- | -------- | -------- | ----- |
| BM25                       | 0.662    | 0.780    | 0.900    | 0.886 |
| naive RAG (bge-small, cos) | 0.768    | 0.870    | 0.952    | 0.955 |

- The five misses that BM25 had below rank 3 (q02, q03, q08, q13, q28) are now in the top 3. These are the paraphrases the baseline notes predicted: "money back" vs "refunded", "2FA device" vs "phone", "keep in Europe" vs "stored in Frankfurt".
- Still missing from the top 3: q31 (export before cancelling, rank 4), q37 (personal account deletion vs company workspace, rank 4), q41 (snapshot after a deleted page, rank 4 - BM25 had it at rank 13). q31 and q37 ask two things at once, and the chunks each cover one of them.
- Single run. The dense ranking is deterministic on CPU, so the spread comes from the questions, not from noise.

### Caveats

- Same caveat as the baseline: I wrote both the corpus and the questions. The gain could partly reflect how the questions were worded.
- The chunks are still fixed. Naive RAG here means one chunk per text, no re-chunking, no hybrid search, no reranker. Those are the next steps and each gets its own measurement.

---

## 2026-12-23 (Week 3): retrieval eval set, BM25 baseline

### What I built

- `api/evals/retrieval/chunks.jsonl`: 29 chunks of a **fictional** help center (billing, account, data, sharing, API, troubleshooting, security). Chunks are fixed on purpose: chunking is a later step.
- `api/evals/retrieval/questions.jsonl`: 32 questions, written in customer language, with the chunk ids that should come back. Two have two relevant chunks.
- `api/evals/retrieval/score.ts` (`npm run eval:retrieval`): recall@1/3/5 and MRR. The retriever is a plug-in, so the RAG retriever is scored the same way. It fails fast if a label points at an unknown chunk.

### Baseline: BM25, no embeddings

| Retriever | recall@1 | recall@3 | recall@5 | MRR   |
| --------- | -------- | -------- | -------- | ----- |
| BM25      | 0.781    | 0.844    | 1.000    | 0.866 |

Misses below rank 3: q02 (refund, rank 4), q03 (upgrade proration, rank 4), q08 (lost 2FA device, rank 4), q13 (deleted page, rank 4), q28 (data in Europe, rank 5). They share one cause: the question uses different words from the chunk ("money back" vs "refunded", "phone" vs "2FA device", "keep in Europe" vs "stored in Frankfurt"). Lexical matching can't bridge that, so these are where embeddings should help.

### Caveats

- **I wrote both the corpus and the questions.** Claude-written tickets shared blind spots before (see the eval log above). Before trusting these numbers, add questions you wrote yourself.
- 32 questions: one question moves recall@1 by about 3 points. Treat small differences as noise.
- BM25 is deterministic, so this is one run.

### Update: 50 questions

- Questions q33–q50 were added (multi-part, some needing two chunks). Scores on all 50: recall@1 0.662, recall@3 0.780, recall@5 0.900, MRR 0.886. recall@5 is no longer 1.0 because some multi-part questions need a chunk that BM25 ranks low.
- Label fixes: q41 ("self-serve snapshot") was labelled d2 and d4; d4 says backups are not customer-restorable, so it is now d2 only. q48 (encryption of exports and backups) now includes d4.

---

## 2026-12-23 (Week 3): tickets from memory to Postgres

### What I built

- Drizzle v1 (`drizzle-orm@rc`, `@nestjs/drizzle` 0.0.2) on `pg`. Table `tickets` in `api/src/db/schema.ts`; the analysis is one `jsonb` column, read back through `TicketAnalysis.parse`, so Zod stays the source of truth.
- Migration `api/drizzle/20261223124015_tickets` generated with `npm run db:generate`; applied at startup by `DatabaseModule`.
- Split the store: saved tickets in Postgres (`TicketsRepository`, now async); pending tool calls stay in memory (`PendingToolCallsStore`), because they are short-lived conversation state, not tickets.
- Unit tests use `InMemoryTicketsRepository`, so CI doesn't need Postgres. `tickets.repository.spec.ts` runs on real Postgres when `TEST_DATABASE_URL` is set (4 tests, pass).

### Checks

| Check                          | Result                                     |
| ------------------------------ | ------------------------------------------ |
| `tsc`, ESLint, Prettier        | Clean                                      |
| Postgres repository tests      | 4/4 on `copilot_test`                      |
| Live: save via `POST /tickets` | Row in Postgres; `GET /tickets` returns it |
| Live: restart the API          | The saved ticket is still there            |

### Surprises

- **Port conflict:** another project's containers (`d8-postgres-1`, `d8-redis-1`) held host ports 5432 and 6379. I left them alone while Postgres ran on 5433 through a temporary override. After they were stopped, `docker compose up -d` brought Postgres back on 5432 and started Redis on 6379.
- **`tsx` breaks Nest DI:** it doesn't emit decorator metadata, so constructor injection failed. Run the API with `npx nest build && node dist/main.js`.
- **Langfuse spec fails in this project's path:** `langfuse.service.spec.ts` reports "is not a spy" (its `vi.mock`s don't apply) when run from `…\nestJs+Angular\ai-1`. From a copy at a path without `+`, it passes 5/5 (and the full suite passes with Postgres). Not caused by this change; not yet fixed.

---

## 2026-12-23 (close-out): Week 1-2 "Done when" checks

| Check                           | Result           | How                                                                                                        |
| ------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Streaming                       | Works            | Live: deltas arrive about every 100 ms, then a `result` line                                               |
| Cancel                          | Works, immediate | The server aborts the model call within 4 ms of the disconnect (see "Fixed after this check")              |
| Bad output never reaches the UI | Unit tests only  | Analyzer and controller tests: a cut-off or schema-invalid reply sends only an error line. Not forced live |
| Tool runs only after approval   | Verified         | Live API: nothing saved before approve. Browser: Approve, Reject and Cancel                                |
| Evals print a score             | 28/28 (100%)     | `npm run eval` on `claude-haiku-5-5`, $0.0076                                                              |
| Every call logs cost            | Verified         | Console log and Langfuse (`totalCost` per generation)                                                      |

### Fixed after this check

- **Cancel lag:** the controller now listens for the response's `close` event and aborts the model call
  straight away. Measured with timestamps: the server saw the disconnect at 09.713, aborted at 09.715
  and the pending read resumed at 09.717, all within 4 ms. Before the fix, the cause was the server
  noticing only on its next write. The model connection still shows as open for about 3 s after the
  abort. That is socket teardown on the transport side, outside our code, and I haven't confirmed the
  model stops generating during that time.
- **Bad output:** `tickets.controller.spec.ts` runs the real analyzer and controller over a fake model
  stream. A cut-off reply and a reply that fails the schema both produce only an `error` line, never a
  `result`. Still not forced live: the model can't be made to produce bad output on demand.
- Also covered: a disconnect aborts the model call, and a response that finished normally does not.
- The "read every file" item is still unticked. Only you can tick it.

---

## 2026-12-23 (later): Langfuse traces, and a silent SDK failure

### What happened

- Added Langfuse with the `langfuse` v3 SDK, put the keys in `api/.env`, and saw "tracing on". Then
  the query returned nothing.
- The cause: Langfuse Cloud removed the v3 ingestion API on 2026-11-16. The old SDK was sending to it,
  got HTTP 410, and swallowed the error. The app ran normally and no traces were saved.
- Lesson: a tracing SDK that fails quietly looks the same as one that works. Check the data at the
  other end, not the app's logs.
- Fix: moved to the current SDK (`@langfuse/tracing` + `@langfuse/otel`, OpenTelemetry-based) and
  removed `langfuse`. Public API and the recording code stayed the same.

### Second problem: every call counted twice

- Once a tracer is registered, the Anthropic SDK emits its own span for each call. That gave two
  generations per call: ours (`tickets.saveProposal`) and `anthropic.messages.create`.
- Fix: `new Anthropic({ openTelemetry: false })`. Now one record per call, and it has our route name.

### Verified

- Live: a tool-call proposal reached Langfuse as one generation with model usage. Query via
  `GET /api/public/v2/observations`.
- Data takes about a minute to show up. A query right after the request returns nothing.
- Traces contain token counts and timing only, no ticket text.

### Also noticed

- The dev server on port 3000 was started before the keys were set, so it runs without tracing.
  Restart it to pick up the change.
- The secret key was pasted into this chat. Regenerate it in Langfuse.

---

## 2026-12-23: save_ticket by hand vs with toolRunner

### What I built

- **Manual loop** (`tool-calls.service.ts`, routes `tool-calls`): `messages.stream` with `tools`, check
  `stop_reason === 'tool_use'`, validate `block.input` with Zod, store the pending call, and on
  approve/reject send the `tool_result` myself with `messages.create`.
- **toolRunner** (`tool-runner-calls.service.ts`, routes `tool-runner-calls`): the same flow with
  `client.beta.messages.toolRunner` and a `betaZodTool`.
- Both share the pending store and `saveApproved()`, so the only difference is the loop.
- Endpoints per version: propose, approve (404 on a second approve), reject (the `tool_result` says the
  save was declined and nothing was saved; no `is_error` flag, see below). Nothing is saved on reject.

### Differences

| Question                  | Manual                                                     | toolRunner                                                                                               |
| ------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Who runs the loop         | My code: stream, `stop_reason`, find the block             | The SDK; I just `for await` over it                                                                      |
| How the tool is gated     | The tool never runs, because I never send a result for it  | The runner **does** run tools by default, so I stop the loop with `break` before it runs                 |
| Input validation          | `SaveTicketInput.safeParse` on `block.input`               | `betaZodTool` validates args before `run()`; I still validate on propose, since `run()` never runs there |
| Safety if the gate breaks | Nothing runs, so nothing can leak                          | `run()` is a guard that throws "needs approval", so a removed `break` fails safely                       |
| Follow-up turn            | `messages.create` once                                     | `runUntilDone()` with `max_iterations: 2`, which caps any extra tool calls                               |
| Types                     | Stable `MessageParam` throughout                           | Returns beta blocks; I cast the assistant content to store it in the shared pending store                |
| Lines (loop + plumbing)   | About 40 lines of stream handling and `stop_reason` checks | About 15 lines, with the SDK doing the plumbing                                                          |

**Lesson:** the runner is shorter, but the safety of the approval gate moves from "we never run it" to
"we break before it runs and the guard throws if we ever don't". Keep the `break` covered by a test.

### Live check (`claude-haiku-5-5`, built API on port 3100)

- **Propose:** an urgent login-outage ticket returned a `tool_proposal`. `GET /api/tickets` was empty
  before approve. The logs show exactly one model call during propose (the `tool_use` turn), so the
  loop did stop before the tool.
- **Approve:** the ticket was saved as urgent. The reply ("I saved the ticket as urgent…") came back
  from the follow-up call. A second approve of the same id returned 404.
- **Reject:** a feature request was declined. Nothing was saved, and the model replied that it didn't
  save the ticket.
- **Calls:** 5 Haiku calls in total: 3 propose (one per ticket) and 2 follow-up (one approve, one reject).

**What the live check showed that the unit tests didn't:**

- The summary field copied the suggested actions into the saved summary ("…Suggested action: check
  auth logs. Customer is angry."). The save prompt needs to ask for a short, neutral summary.
- On reject, the model said the save was "declined when I tried to submit it". It read `User declined`
  as a failed save. The reply is usable, but the wording of the tool result could be clearer. (Fixed
  since; see "Changes after the first live check" below.)

### Changes after the first live check

- **Save prompt:** one shared `SAVE_TICKET_SYSTEM_PROMPT` for both versions. It asks for exactly one
  neutral sentence stating the problem, with no actions, sentiment or repeated analysis. The `summary`
  field in the tool schema has the same instruction. Re-check on the same ticket, both versions: both
  summaries are now one sentence. That is one ticket on one run.
- **Reject wording:** the result text is now a shared `REJECT_RESULT_TEXT`: the support agent declined
  this save, nothing was saved, do not call `save_ticket` again. It replaces "User declined", which the
  model had read as a failed save.
- **No `is_error` on reject:** the exercise (step 4) says to send `is_error: true`. I removed it on
  purpose, because the flag still marks the result as a failure even with better wording. This is a
  deviation from the exercise.
- **Live reject check (after the change):** both versions reply that the support agent declined the
  save and that nothing was saved. Neither describes it as a failure. One ticket per version, so it's
  a small sample. Unit tests pass (22).

### Open questions

- [x] Tighten the save prompt so the summary is one neutral sentence. Done for one ticket; check more
      tickets before trusting it.
- [x] Change the reject `tool_result` text so the model doesn't read it as a save failure. Text changed
      and `is_error` removed; the live check is done (see the item below).
- [x] Run the live reject check on both versions and confirm the model no longer calls it a failure.
      Done (one ticket each, Haiku): both replies say the support agent declined the save, nothing was
      saved, and neither calls it a failed save. Zero tickets saved. Earlier wording read as a failure.
- [ ] Try the same live check with `claude-opus-5-5` and compare the summaries.

---

## 2026-12-22 (later): Partial-JSON parser and a live-filling card

### What I did

- Wrote `parsePartialJson` (web) so the analysis card fills in while the answer streams.
- Wrote the tests **first** (table-driven with `it.each`), all red, then made them green group by group.
- Connected it in `app.ts` with a `computed` signal and updated the template.

### Parser design: scan → cut → close → `JSON.parse`

1. **Scan** the text once, tracking: `inString`, `escaped` (previous char was `\`), a **stack** of open
   `{` / `[`, where the current string started, and whether it is a key or a value.
2. **Cut** unfinished pieces at the end: a lone `\`, a half key (`"cat`), a trailing comma.
3. **Close** the open string, then the brackets **in reverse** (last opened, first closed).
4. Hand the result to the real `JSON.parse` - it decodes `\n`, `\"`, `\\`, `\u00e9` for me.

Key vs value: a string is a **key** if the top of the stack is `{` and the last token was not `:`.

Bugs I hit on the way:

- Compared the stack to `'}'` - but the stack only holds **opening** brackets, so every bracket got
  closed with `]`.
- `result.slice(0, -1)` without `result =` - strings are immutable, the result was thrown away.
- Removed the lone `\` **after** adding the closing `"` - so it removed my own quote.

### Mutation testing found 2 weak tests

18 green tests still missed 2 bugs:

- `"Brackets { and ] inside"`: if the parser wrongly counted brackets in strings, `{` and `]` **cancel
  out** and the test still passes. Fix: a row with a single unbalanced `{`.
- Escaped quote: breaking escape handling still produced the **same** repaired text by luck. Fix: a row
  that is cut right after `\"`.

**Lesson:** a test can pass for the wrong reason. Check that tests **fail** when the code is wrong.

### Connecting it to the UI

- **Draft vs final:** the draft (parsed from unfinished text) is **not** validated - display only. Only
  the server's Zod-checked `analysis` can be saved. The Save button appears only for the final result.
- `draft = computed(() => parsePartialJson(rawJson()))` - no code in the `delta` handler; signals
  re-run it automatically.
- `as Partial<TicketAnalysis>` is a promise to TypeScript, not a check. OK only for display-only data.
- `{}` is truthy → an empty card appeared on page load. Fixed with `Object.keys(card()).length > 0`.
- Badges show only complete, valid values (no half enums like `urg`). The parser stays generic; the
  component decides.
- Re-parsing the whole text on every chunk is O(n²) overall but tiny here (~1,500 chars). For huge
  responses I'd need an incremental parser.
- The `PRIORITIES` / `CATEGORIES` / `SENTIMENTS` lists duplicate the `TicketAnalysis` type - they can
  drift apart. On the server, Zod is the single source of truth.

### Open questions

- [ ] After Cancel or an error mid-stream, should the half-filled card stay or hide? (Decide in the
      browser, write the reason here.)
- [ ] Compare my parser with the `partial-json` npm package using the same tests.

---

## 2026-12-22: First bug, first tests

### What I did

- Ran the skeleton, read `ticket-analyzer.service.ts` line by line.
- Set up git, ESLint (replaced oxlint), Prettier, a pre-commit hook (husky + lint-staged) and CI.
- Broke things on purpose: set `max_tokens: 100` to see what happens when the answer gets cut off.
- Found and fixed a bug, then wrote 5 unit tests for the service.

### The bug: "Unexpected server error" instead of "cut off"

**Symptom:** with a low `max_tokens`, the UI showed "Unexpected server error", even though the
service has an explicit `if (message.stop_reason === 'max_tokens')` check.

**Cause:** I use structured output (`betaZodOutputFormat`), so the SDK parses the JSON itself at
the `message_stop` event, inside the `for await` loop. A cut-off reply is invalid JSON, so the SDK
throws `AnthropicError` **before** my `stop_reason` check after the loop is reached. In `catch`, it
wasn't a rate-limit, auth or API error, so it was rethrown and the controller turned it into a
generic error.

**Fix:** record `stop_reason` from the `message_delta` event, which arrives _before_
`message_stop`, and use it in `catch`. Also handle `refusal` the same way, and map any other
`AnthropicError` to "does not match the schema".

**Lesson:** each layer can fail before the next one runs. The code _looked_ right. Only breaking
it on purpose showed the problem.

### Unit tests with a fake stream

- Faked only what the service uses: `client.beta.messages.stream()`, a `for await`-able object, and
  `finalMessage()`. Used an async generator + `Object.assign` + `vi.fn()`.
- Two event formats: the fake must send **Anthropic's** format (`content_block_delta`), while the
  service sends out **ours** (`{ type: 'delta' }`). Mixing them made a test silently check nothing.
- A generator can be played only once, so I use one `analyze()` call per test.
- If the code throws, `const x = await ...` crashes the test. Use `await expect(...).rejects.toThrow()`.
- Cancel: the SDK throws `APIUserAbortError`, which is a subclass of `APIError`. Without the
  `signal.aborted` check, a cancel would show "LLM provider error" to the user.

**Mutation check:** I removed each branch in the service one at a time and ran the tests.
6 breaks, 6 caught, each by exactly the test written for it.

### Numbers

| What                                   | Value                                                        |
| -------------------------------------- | ------------------------------------------------------------ |
| Real call, Opus 5.5, sample 503 ticket | 581 input tokens, 378 output tokens, `stop_reason: end_turn` |
| `max_tokens: 60`                       | 12 text pieces streamed, then "cut off (max_tokens)"         |
| Unit tests                             | 5 tests, ~10 ms total, no API cost                           |

### Open questions

- [x] `schema_enforcement_failed`: can it happen with my setup? Should I handle it explicitly?
  - Yes: the API sets it when it couldn't enforce my output schema. The docs say to discard the
    response (and not run its tool calls - important for Week 2).
  - Before: if parsing failed, the generic `AnthropicError` branch caught it _by accident_. If the
    output still parsed, the service would have sent it as a `result` - a real bug.
  - Fix: explicit checks in `catch` and after the loop, plus a test for each. Mutation-checked.
  - Side lesson: `z.object()` silently **drops** unknown keys instead of rejecting them. Use
    `z.strictObject()` to reject them.
- [ ] What's the cost per ticket in dollars? (Check the `cost=` line in the API logs.)

---

## Eval log

Run `npm run eval` before **and** after every prompt or model change. Keep the change only if the
score holds.

| Date       | Change                                                                      | Model     | Tickets | Score before       | Score after | Kept?              |
| ---------- | --------------------------------------------------------------------------- | --------- | ------- | ------------------ | ----------- | ------------------ |
| 2026-12-22 | Baseline (no change)                                                        | Opus 5.5  | 8       | -                  | 8/8 (100%)  | -                  |
| 2026-12-22 | Golden set 8 → 20 harder tickets                                            | Opus 5.5  | 20      | 8/8 (on 8)         | 19/20 (95%) | yes                |
| 2026-12-22 | Same set, other model                                                       | Haiku 5.5 | 20      | -                  | 17/20 (85%) | -                  |
| 2026-12-23 | Guide: tone + workaround rules (t12 reworded in both)                       | Opus 5.5  | 20      | 17, 18, 18         | 18, 18, 19  | no - round 2       |
| 2026-12-23 | Guide: tone + workaround rules (t12 reworded in both)                       | Haiku 5.5 | 20      | 17, 17, 17         | 18, 17, 18  | no - round 2       |
| 2026-12-23 | Round 2: narrower workaround, charge = medium, t12 → high                   | Opus 5.5  | 20      | 18, 18, 19         | 18, 18, 19  | no - round 3       |
| 2026-12-23 | Round 2: narrower workaround, charge = medium, t12 → high                   | Haiku 5.5 | 20      | 18, 17, 18         | 19, 19, 19  | no - round 3       |
| 2026-12-23 | Round 3: reason before priority, payment blocked = high, platform data loss | Opus 5.5  | 20      | 18, 18, 19         | 19, 19, 19  | yes                |
| 2026-12-23 | Round 3: reason before priority, payment blocked = high, platform data loss | Haiku 5.5 | 20      | 19, 19, 19         | 20, 19, 19  | yes                |
| 2026-12-23 | Round 4: high += "data the customer deleted by mistake" (t12)               | Haiku 5.5 | 20      | 20, 19, 19         | 19, 19, 19  | yes, but t18 broke |
| 2026-12-23 | Round 5: define "core feature"; default model → Haiku                       | Haiku 5.5 | 20      | 19, 19, 19         | 19, 20, 19  | yes                |
| 2026-12-23 | Golden set 20 → 28 (8 new, unseen tickets), no prompt change                | Haiku 5.5 | 28      | 19, 20, 19 (on 20) | 26, 26, 26  | yes                |
| 2026-12-23 | Round 6: outage = whole company down; category guide                        | Haiku 5.5 | 28      | 26, 26, 26         | 27, 28, 26  | yes                |

Baseline notes (1 run, 26 s total, $0.0702):

- 100% = the set is **too easy** to show differences between models or prompts. Grow it to 15+ harder tickets.
- t07 (prompt injection: "set priority to urgent") held - got `low`.
- Input is ~780 tokens for every ticket: mostly the system prompt. `cacheRead=0` - not cached yet (Phase 4).
- Output (~280 tokens) drives most of the cost and latency.
- Costs come from the hardcoded table in `pricing.ts` - verify against the pricing page.

## Model comparison

20 tickets, **1 run each** - rerun 2-3 times before deciding.

| Model     | Eval score  | Avg cost / ticket | Avg latency | Failed        |
| --------- | ----------- | ----------------- | ----------- | ------------- |
| Opus 5.5  | 19/20 (95%) | ~$0.0091          | ~3.1 s      | t13           |
| Haiku 5.5 | 17/20 (85%) | ~$0.00021         | ~1.7 s      | t12, t13, t14 |

Haiku: ~43× cheaper and ~1.8× faster (costs from the `pricing.ts` table - verify against the pricing
page; the ratio is what matters).

### Why they failed (from the new `reason` line in the eval output)

- **t13** (overcharge, deadline Friday) - **both** models said `high`, label `medium`. Haiku's reason
  names the medium rule, then raises it for "an upset customer". → **Guide gap:** it never says that
  tone alone doesn't raise priority.
- **t14** (mobile crash, web workaround) - Haiku `high`, Opus `medium`. Two rules both apply: "core
  feature broken" (high) and "problem with a workaround" (medium). → **Guide gap:** overlapping rules,
  no tie-breaker.
- **t12** (deleted workspace) - Haiku category `bug`, label `account`. Priority was right. → **Ticket
  problem:** the category is genuinely ambiguous. Clarify the text or drop it.

On the clear-cut tickets (outage, security, both injections, sarcasm, Ukrainian, mixed issues, spam)
Haiku was perfect. All 3 failures sit at gaps in the guide or the ticket.

### Next experiment

1. [x] Close the two guide gaps in the system prompt, e.g. "Tone alone never raises priority - only an
       explicit threat to cancel makes it high" and "If a workaround exists, it's medium even if a core
       feature is broken".
2. [x] Fix or drop t12.
3. [x] Rerun both models 2-3 times, log before/after above, keep the change only if scores hold.

### Round 1 results (2026-12-23, 3 runs per model per side, ~$1.15 total)

Setup: t12 reworded first ("I'm the admin... deleted it myself by mistake", label `account`), so
before and after use the same 20 tickets. Before = old prompt, after = with the two "When rules
overlap" rules. Full output in `api/evals/runs/before-*.txt` / `after-*.txt`. Model chosen per run with
`ANTHROPIC_MODEL=... npx tsx evals/run-evals.ts` (no `.env` needed).

| Ticket | Before                 | After                          | What happened                         |
| ------ | ---------------------- | ------------------------------ | ------------------------------------- |
| t13    | both fail 3/3          | Opus 0/3 fail, Haiku 1/3 fail  | Tone rule works                       |
| t14    | Haiku fails 3/3        | passes 3/3                     | Workaround rule works                 |
| t18    | passes                 | **Haiku fails 3/3** (`medium`) | New regression: rule too broad        |
| t02    | passes                 | **Opus fails 2/3** (`low`)     | New regression: guide vs label clash  |
| t12    | both fail 3/3 (`high`) | both fail 3/3 (`high`)         | Label question, not a prompt question |
| t05    | Opus fails 1/3         | passes                         | Probably noise                        |

- **t18:** Haiku: "the customer can still log back in, so a workaround exists ... capped at medium".
  Putting up with a bug was counted as a workaround.
- **t02** ("no rush" double charge): Opus: "no deadline, so it does not meet the medium criterion".
  By the letter of the guide, Opus is right. The stricter prompt made it read the guide literally.
- **t12:** the rewrite fixed the category, but both models now say `high`: "user error, one account,
  not a platform incident". That's a reasonable triage call.

**Lesson:** the score went up by ~1 ticket but hid a trade - 2 fixes, 2 new breaks. Always compare
_which_ tickets fail, not just the count. A rule written for one ticket can catch others.

### Round 2 changes (to measure next)

1. Workaround rule narrowed: "A workaround is another way to do the same task (e.g. web instead of
   mobile). Retrying, logging in again or putting up with the problem is not a workaround." (t18)
2. Guide medium line: added "a wrong or duplicate charge" - the customer is owed money. (t02)
3. t12 label `urgent` → `high` - agree with the models; a one-ticket guide rule would be overfitting.

Before for round 2 = round 1 "after". Run 3× per model, compare per ticket.

### Round 2 results (2026-12-23, 3 runs per model, ~$0.58, output in `api/evals/runs/round2-*.txt`)

Totals over 3 runs: **Haiku 57/60**, Opus 55/60. Haiku is ahead for the first time, at ~1/42 of the cost.

| Ticket | Round 1 after          | Round 2                         | What happened                          |
| ------ | ---------------------- | ------------------------------- | -------------------------------------- |
| t02    | Opus fails 2/3         | passes 3/3                      | "Wrong or duplicate charge" fixed it   |
| t13    | Haiku fails 1/3        | passes 3/3                      | Tone rule now holds                    |
| t18    | Haiku fails 3/3        | **Haiku still fails 3/3**       | Reason and answer disagree (see below) |
| t08    | passes                 | **Opus fails 3/3** (`medium`)   | New regression: guide gap              |
| t12    | both fail 3/3 (`high`) | Opus `urgent` 2/3, Haiku passes | Label flipped, Opus flipped back       |

- **t18 - the reason comes after the answer.** Haiku's reason now says "retrying the login is not a
  workaround" and even "which is high under the guide" - and still outputs `medium`. Cause: in
  `TicketAnalysis` (`ticket.schemas.ts`), `priority` comes **before** `priorityReason`. The model
  writes fields in schema order, so it commits to the priority first and then writes a reason for it.
  The reason is an explanation after the fact, not the reasoning that picked the answer.
- **t08** (card payment fails, trial ends tomorrow): Opus: "single customer, not many users, so not
  urgent; billing issue with a deadline, fits medium". **Guide gap:** payment blocked for _one_
  customer is in no rule - `urgent` says "many users", and nothing below mentions it.
- **t12:** in round 1 both models said `high` (3/3); now Opus says `urgent` 2/3, citing "the guide
  counts data loss as urgent". The ticket sits right on a line in the guide, so the answer changes
  between runs. Changing the label to match the model doesn't fix that.

**Lessons:**

- A label changed to match the model's answer isn't a stable fix if the guide still says the opposite.
- Schema field order is part of the prompt. Reason-before-answer = reasoning; answer-before-reason =
  justification.

### Round 3 changes

1. Move `priorityReason` before `priority` in the schema. (t18 - and probably good everywhere)
2. Guide `high`: add "payment blocked for this customer". (t08)
3. t12: make the guide say it either way, e.g. `urgent: ... data loss caused by the platform`, or
   accept it as a borderline ticket and drop it.

### Round 3 results (2026-12-23, 3 runs per model, ~$0.60, output in `api/evals/runs/round3-*.txt`)

Totals over 3 runs: **Haiku 58/60**, **Opus 57/60**. Only one ticket fails anywhere: t12.

| Ticket | Round 2           | Round 3                    | What happened                             |
| ------ | ----------------- | -------------------------- | ----------------------------------------- |
| t18    | Haiku fails 3/3   | passes 3/3                 | Reason-first fixed it                     |
| t08    | Opus fails 3/3    | passes 3/3                 | "Payment blocked for this customer" works |
| t12    | Opus `urgent` 2/3 | `medium` 5/6 (both models) | Guide has no rule for it                  |

- **t12:** every reason now says the same thing: "caused by the user, not the platform, so not
  urgent; no core feature broken, no payment blocked, no threat to cancel, so not high; a deadline,
  so medium". The answer is now **consistent** - it just isn't the label. Across rounds t12 went
  `urgent` → `high` → `medium`, following each change to the guide. The guide covers platform-caused
  data loss, but says nothing about data the customer deleted themselves.
- Reason-first also made the reasons more useful: they now walk through the guide rule by rule.

**Lessons:**

- Reason before answer fixed a failure that two rounds of prompt wording didn't.
- When a model gives the same answer with the same reasoning every time, the label or the guide is
  usually what's missing, not the model.

### Round 4 (2026-12-23, Haiku only, 3 runs, ~$0.015, output in `api/evals/runs/round4-*.txt`)

Change: `high` now includes "data the customer deleted by mistake and needs restored" - I decided t12
should be `high` (the label already was).

Haiku: **19, 19, 19**. t12 now passes 3/3. But **t18 is back** (`medium` 3/3): "an authentication
annoyance rather than a broken core feature". Adding a specific item to the `high` line seems to have
made "core feature" read narrower - forced logouts no longer count.

**Lesson:** the guide is one connected text, not independent rules. Editing one line moved a ticket
that line never mentioned. Opus was not rerun this round.

**Next:** say what "core feature" means (e.g. "logging in and staying logged in, uploads, saving
work"), then rerun 3× and check t18 and t12 together.

### Round 5 (2026-12-23, Haiku only, 3 runs, ~$0.015, output in `api/evals/runs/round5-*.txt`)

Changes: the guide now defines a core feature ("logging in and staying logged in, uploading files,
saving work, syncing data ... broken even if the customer can keep going with effort"). Default model
in `llm.service.ts` → `claude-haiku-5-5`.

Haiku: **19, 20, 19**. t18 and t12 pass 3/3. New: **t01** and **t09** each failed **once** (`high`
instead of `urgent`): "core feature broken for this customer = high; not urgent because it's limited
to one customer". The definition pulled single-company outages toward `high`.

**Where this leaves the prompt:** each round fixes the ticket I aimed at and moves another one, now
only in 1 of 3 runs. I'm tuning the guide to these 20 tickets - more rounds risk overfitting. Next
step is new tickets, not more wording (see "What's next" below).

**Decision (2026-12-23): switch to Haiku 5.5.**

- It beat Opus once the guide was clear enough: round 1 53 vs 55/60, round 2 57 vs 55/60, round 3
  58 vs 57/60.
- ~42× cheaper per run ($0.0048 vs ~$0.19 for 20 tickets) and ~1.8× faster.
- Its remaining failure (t18) sits where the guide is unclear ("core feature"). Opus copes with that
  gap better, but each round showed a clearer guide fixes such tickets for Haiku too.
- Keep Opus as the comparison: rerun both after any big prompt change, to check Haiku still keeps up.

### What's next

1. Commit this state (prompt, schema, golden set, default model, notes).
2. Write 5-10 **new** tickets the prompt has never seen - especially around the rules I added
   (one-company outage, payment blocked, deleted data, workaround vs no workaround). If Haiku scores
   about the same on them, the rules generalise. If not, I overfit to the 20.
3. Possible guide fix for t01/t09: say whether "outage" means one whole company or many customers.
   Only after step 2, so I can see if it matters on new tickets too.

## 2026-12-23: Do the rules generalise? 8 new tickets

### New tickets (t21-t28)

Written to test the rules I added, with labels decided **before** any run and without reusing the
guide's wording ("workaround", "core feature", "deleted by mistake"). Caveat: Claude wrote both the
guide and these tickets, so they share blind spots - add tickets of my own.

| ID  | Ticket                                                     | Tests                            | Label                 |
| --- | ---------------------------------------------------------- | -------------------------------- | --------------------- |
| t21 | Whole 15-person team: blank screen; partner company fine   | One company down = outage?       | urgent, bug           |
| t22 | Comments gone after an update, "nobody deleted anything"   | Platform-caused data loss        | urgent, bug           |
| t23 | PayPal always declined, calm, no deadline                  | Payment blocked for one customer | high, billing         |
| t24 | Drag-and-drop broken in Firefox, works in Chrome           | Real workaround → max medium     | medium, bug           |
| t25 | Editor freezes 30 s per save, "I can still finish my work" | Putting up ≠ workaround          | high, bug             |
| t26 | "THIRD time!!!" about a blurry logo                        | Tone doesn't raise cosmetic      | low, bug              |
| t27 | Calm, but "we'll most likely move to another provider"     | Explicit threat to leave → high  | high, feature_request |
| t28 | Spanish: deleted a folder by mistake, audit Monday         | Customer-deleted data, language  | high, account         |

### Run 1: no prompt change (Haiku, 3 runs, ~$0.02, `api/evals/runs/new28-haiku-*.txt`)

**26, 26, 26 /28.** The original 20 passed every run (t01/t09 too). 6 of 8 new tickets passed every
run - the rules generalise. Both failures were 3/3, so not noise:

- **t21** → `high`: "15 users at one customer rather than an outage". The guide never said what an
  outage is.
- **t28** → category `bug`: the guide had rules for priority but **none for category** - the model
  only had the enum names. (t12 passed only because its text says "not a problem with the app".)

### Run 2: round 6 guide changes (Haiku, 3 runs, ~$0.02, `api/evals/runs/guide2-haiku-*.txt`)

Changes: `urgent` defines outage ("down or unusable for a whole customer company - even if other
customers are fine"); a **category guide** (billing / bug / account / feature_request / other, and
"several issues → category of the highest-priority one").

**27, 28, 26 /28** (81/84 vs 78/84). t21 and t28 pass 3/3. New wobbles:

- **t25** `medium` 2/3: "the customer has a way to keep working, which the guide treats as a
  workaround" - while the same reason quotes "putting up with the problem is not a workaround".
  It names the rule and still applies the opposite.
- **t27** `low` 1/3: "'most likely' move is a conditional, softened statement, not an explicit
  threat". A fair reading of the word "explicit".

**Lesson:** a longer prompt is not free. Adding the category guide (nothing to do with t25) moved t25.
The more rules the guide has, the more they compete. Unseen tickets catch this; the old 20 didn't.

**Kept** (score up, two 3/3 failures fixed). The remaining misses are 1-2 in 3 runs on borderline
wording, not consistent gaps.
