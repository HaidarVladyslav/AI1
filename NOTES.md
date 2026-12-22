# Learning log: Support Copilot

What I tried, what broke, what I learned, and the numbers. Newest entries on top.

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

| Date       | Change                           | Model     | Tickets | Score before | Score after | Kept? |
| ---------- | -------------------------------- | --------- | ------- | ------------ | ----------- | ----- |
| 2026-12-22 | Baseline (no change)             | Opus 5.5  | 8       | -            | 8/8 (100%)  | -     |
| 2026-12-22 | Golden set 8 → 20 harder tickets | Opus 5.5  | 20      | 8/8 (on 8)   | 19/20 (95%) | yes   |
| 2026-12-22 | Same set, other model            | Haiku 5.5 | 20      | -            | 17/20 (85%) | -     |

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

1. Close the two guide gaps in the system prompt, e.g. "Tone alone never raises priority - only an
   explicit threat to cancel makes it high" and "If a workaround exists, it's medium even if a core
   feature is broken".
2. Fix or drop t12.
3. Rerun both models 2-3 times, log before/after above, keep the change only if scores hold.

**Decision:** _(pending the experiment - if Haiku catches up after the guide fix, it's the better
choice at a fraction of the cost)_
