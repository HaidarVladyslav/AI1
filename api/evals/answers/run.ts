/**
 * Answer eval: runs each question through the real AnswersService (naive RAG retrieval, then the
 * model) and checks three things:
 *   retrieved:  an expected section is in the top TOP_K sources (a retrieval miss)
 *   cited:      the answer cites an expected section
 *   facts:      every mustMention pattern appears in the answer
 * Refusal cases (refuse: true) pass only if the answer says it doesn't know, with no citations.
 *
 * Run: npm run eval:answers   (calls the model: a few cents on Haiku)
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { AnswersService, TOP_K } from '../../src/answers/answers.service.js';
import type { AnswerEvent } from '../../src/answers/answers.schemas.js';
import type { LlmService } from '../../src/llm/llm.service.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { relations } from '../../src/db/relations.js';
import { HelpChunkStore } from '../../src/rag/help-chunk.store.js';
import { HelpRetriever } from '../../src/rag/help-retriever.service.js';

interface Case {
  id: string;
  question: string;
  cites?: string[];
  mustMention?: string[];
  refuse?: boolean;
}

// How the model declines. Widened after a correct refusal ("I can't answer that from the help
// center") was scored as a failure; the check is for an honest "no", not for one exact phrase.
const REFUSAL =
  /don'?t know|do not know|can(?:'|no)t answer|cannot answer|not (?:covered|mentioned|included|in the|address)|no information|none of the sections|contact support/i;

try {
  process.loadEnvFile(join(import.meta.dirname, '..', '..', '.env'));
} catch {
  // no .env file - rely on the environment / `ant auth login`
}

const cases: Case[] = readFileSync(join(import.meta.dirname, 'cases.jsonl'), 'utf8')
  .split('\n')
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line) as Case);

// Built by hand (no Nest container) so the script runs with plain tsx. recordUsage is a no-op here.
const llm = {
  client: new Anthropic({ openTelemetry: false }),
  model: process.env.ANTHROPIC_MODEL ?? 'claude-haiku-5-5',
  recordUsage: () => undefined,
} as unknown as LlmService;
// The retriever reads the Postgres index, so run `npm run ingest:help` (and the API worker) first.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const store = new HelpChunkStore(drizzle({ client: pool, relations }));
const service = new AnswersService(llm, new HelpRetriever(store));

async function run(question: string) {
  const events: AnswerEvent[] = [];
  for await (const event of service.ask(question, ['public'])) events.push(event);
  const error = events.find((e) => e.type === 'error');
  if (error) throw new Error(error.message);
  const result = events.find((e) => e.type === 'result');
  if (!result || result.type !== 'result') throw new Error('no result event');
  return result;
}

let passed = 0;
let retrievedHits = 0;
let citedHits = 0;
let factHits = 0;
let refusalsScored = 0;
let refusalsCorrect = 0;
let failures = 0;

for (const c of cases) {
  try {
    const result = await run(c.question);
    const expected = c.cites ?? [];
    const retrieved = expected.length === 0 || result.sources.some((s) => expected.includes(s.id));
    const cited = expected.length === 0 || result.citations.some((id) => expected.includes(id));
    const facts = (c.mustMention ?? []).every((p) => new RegExp(p, 'i').test(result.answer));

    let ok: boolean;
    if (c.refuse) {
      refusalsScored++;
      ok = REFUSAL.test(result.answer) && result.citations.length === 0;
      if (ok) refusalsCorrect++;
    } else {
      if (retrieved) retrievedHits++;
      if (cited) citedHits++;
      if (facts) factHits++;
      ok = retrieved && cited && facts;
    }

    if (ok) passed++;
    else {
      failures++;
      console.log(`FAIL ${c.id} "${c.question}"`);
      console.log(
        `     retrieved=${retrieved} cited=${cited} facts=${facts} citations=[${result.citations.join(',')}]`,
      );
      console.log(`     answer: ${result.answer}`);
    }
  } catch (err) {
    failures++;
    console.log(`ERROR ${c.id} "${c.question}": ${(err as Error).message}`);
  }
}

const answerCases = cases.filter((c) => !c.refuse).length;
console.log(
  `\nCases: ${cases.length}. Passed: ${passed}/${cases.length}. (top ${TOP_K} sources shown to the model)`,
);
console.log(`retrieval hit: ${retrievedHits}/${answerCases}`);
console.log(`citation hit:  ${citedHits}/${answerCases}`);
console.log(`facts present: ${factHits}/${answerCases}`);
console.log(`refusals correct: ${refusalsCorrect}/${refusalsScored}`);
await pool.end();
process.exitCode = failures === 0 ? 0 : 1;
