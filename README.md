# Support Copilot (ai-1)

One app that grows through the 11-week plan: NestJS API + Angular UI + Claude.

```
api/   NestJS 12 - LLM calls, streaming, validation, evals
web/   Angular 22 - signals UI, reads the NDJSON stream with fetch
docker-compose.yml   Postgres + pgvector, Redis (from Phase 2)
```

## Run it

```bash
# 1. Credentials (once). Either:
#    a) put ANTHROPIC_API_KEY in api/.env  (get a key at https://platform.claude.com)
#    b) or install the `ant` CLI and run `ant auth login`
cp api/.env.example api/.env

# 2. API  -> http://localhost:3000/api
cd api && npm run start:dev

# 3. Web  -> http://localhost:4200  (proxies /api to :3000)
cd web && npm start

# 4. Evals (calls the real API: ~$0.01 per run on Haiku, ~$0.25 on Opus)
cd api && npm run eval
```

Default model is `claude-haiku-5-5`. On the first 20 golden tickets it matched or beat
`claude-opus-5-5` at about 1/42 of the cost (see the eval log in `NOTES.md`). To compare, set
`ANTHROPIC_MODEL=claude-opus-5-5` in `api/.env` (or for one run:
`ANTHROPIC_MODEL=claude-opus-5-5 npx tsx evals/run-evals.ts`).

## How a request flows

1. Angular `POST /api/tickets/analyze` with `fetch` (not `EventSource`: it can't POST or send auth headers).
2. `TicketsController` returns a `ReadableStream`; one JSON event per line (NDJSON).
3. `TicketAnalyzerService` streams from Claude with **structured outputs** (`betaZodOutputFormat`),
   forwarding text deltas, then validates the final object against the Zod schema.
4. Angular appends deltas to a signal (raw view), then renders the typed result.
5. **Cancel** aborts the fetch, so the stream's `cancel()` aborts the upstream LLM call.
6. Nothing is saved until the user clicks **Confirm & save**: human in the loop.
7. Every call logs tokens, latency and estimated cost (`LlmService.recordUsage`).

## Key files

| File                                         | What to learn from it                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| `api/src/tickets/ticket.schemas.ts`          | One Zod schema = LLM contract + runtime validation + TS type            |
| `api/src/tickets/ticket-analyzer.service.ts` | Streaming, structured output, stop reasons, typed errors                |
| `api/src/tickets/tickets.controller.ts`      | Streaming response with abort on disconnect                             |
| `api/src/llm/llm.service.ts`                 | Single owner of the client, model and usage logging                     |
| `api/src/tickets/save-ticket.tool.ts`        | **Week 2 exercise**: tool use with approval                             |
| `api/evals/`                                 | Golden set + runner, your safety net for every prompt or model change   |
| `web/src/app/ticket-api.ts`                  | NDJSON reader over `fetch`                                              |
| `web/src/app/app.ts`                         | Signals state, cancel, confirm step; **Week 1 exercise** (partial JSON) |

## Checklist

### Weeks 1-2 - LLM foundations

- [ ] Get the scaffold running end to end; read every file in the table above
- [x] Exercise: render the analysis progressively from partial JSON (`app.ts`)
- [x] Add 7+ cases to `evals/golden.jsonl` (aim for 15); record the score per model (28 cases)
- [x] Try a prompt change, re-run evals, keep or revert it based on the score (6 rounds, `NOTES.md`)
- [x] Exercise: `save_ticket` tool with a manual loop and approval (`save-ticket.tool.ts`)
- [x] Same with `client.beta.messages.toolRunner` + `betaZodTool`; write down the differences
- [x] Set up Langfuse (cloud free tier is easiest; self-hosting needs its own compose stack) and send traces
- [x] Done when: streaming + cancel work, bad output never reaches the UI, tool runs only after approval, evals print a score, every call logs cost (bad output is covered by unit tests only, see `NOTES.md`)

### Weeks 3-5 - Production RAG

- [x] `docker compose up -d`; tickets move from memory to Postgres (Drizzle, `api/src/tickets/tickets.repository.ts`; pending tool calls stay in memory)
- [x] Retrieval eval set first (32 questions with the chunks that should come back): recall@k, MRR. BM25 baseline: recall@3 0.844, MRR 0.866 (`npm run eval:retrieval`, see `NOTES.md`)
- [ ] Naive RAG, measure; then structure-aware chunking, hybrid search (pgvector + full-text, RRF), reranking, measuring each step
- [ ] Ingestion as a BullMQ job with content hashing; permission filtering before retrieval; citations in the UI

### Weeks 6-8 - Workflows, then agents

- [ ] Triage workflow in plain code: classify, retrieve, draft, wait for approval (BullMQ + run state in Postgres, idempotency keys)
- [ ] Add one step where the model really chooses its tools
- [ ] Try one framework for a week (Mastra or LangGraph.js) and decide if it earns its place
- [ ] MCP server for the knowledge base (`@modelcontextprotocol/sdk` or `@nestjs/mcp`), connect it to Claude Code

### Weeks 9-10 - Evals and hardening

- [ ] LLM-as-judge for draft quality, calibrated against ~30 tickets you labelled by hand
- [ ] Evals in CI on every PR; model routing (cheap model for classification); prompt caching
- [ ] Per-user rate limits and token budgets; red-team with the OWASP Top 10 for LLM Applications

### Week 11 - Ship

- [ ] Dockerfiles for api and web, deploy, README with architecture diagram, short demo video
