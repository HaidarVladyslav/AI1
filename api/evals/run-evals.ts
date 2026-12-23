/**
 * Minimal eval runner: runs every golden ticket through the real analyzer and checks
 *  - the output matched the schema (the analyzer already enforces this)
 *  - priority and category match the expected labels
 * Prints a score, total cost and per-case failures. Exit code 1 if below the threshold,
 * so it can gate CI later.
 *
 * Run: npm run eval        (costs real money - roughly a few cents per run)
 *
 * Grow this: add real-looking cases whenever you find a failure, track the score over time,
 * and in Phase 4 add an LLM-as-judge check for summary quality.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { LlmService } from '../src/llm/llm.service.js';
import { LangfuseService } from '../src/observability/langfuse.service.js';
import { TicketAnalyzerService } from '../src/tickets/ticket-analyzer.service.js';
import type { TicketAnalysis } from '../src/tickets/ticket.schemas.js';

interface GoldenCase {
  id: string;
  text: string;
  expected: Pick<TicketAnalysis, 'priority' | 'category'>;
}

const PASS_THRESHOLD = 0.75;

try {
  process.loadEnvFile(join(import.meta.dirname, '..', '.env'));
} catch {
  // no .env file - rely on the environment / `ant auth login`
}

const cases: GoldenCase[] = readFileSync(join(import.meta.dirname, 'golden.jsonl'), 'utf8')
  .split('\n')
  .filter((line) => line.trim())
  .map((line) => JSON.parse(line) as GoldenCase);

// Built by hand (no Nest container) so the script runs with plain tsx.
const config = new ConfigService();
const analyzer = new TicketAnalyzerService(new LlmService(config, new LangfuseService(config)));

let passed = 0;
let totalCost = 0;
const failures: string[] = [];

for (const c of cases) {
  let result: TicketAnalysis | undefined;
  let error: string | undefined;
  for await (const event of analyzer.analyze(c.text)) {
    if (event.type === 'result') {
      result = event.analysis;
      totalCost += event.usage.costUsd ?? 0;
    } else if (event.type === 'error') {
      error = event.message;
    }
  }

  const problems: string[] = [];
  if (!result) problems.push(`no result (${error ?? 'unknown error'})`);
  else {
    if (result.priority !== c.expected.priority)
      problems.push(`priority: got ${result.priority}, want ${c.expected.priority}`);
    if (result.category !== c.expected.category)
      problems.push(`category: got ${result.category}, want ${c.expected.category}`);
  }

  if (problems.length === 0) {
    passed++;
    console.log(`PASS ${c.id}`);
  } else {
    console.log(`FAIL ${c.id}: ${problems.join('; ')}`);
    // Why the model chose this - tells you whether the model, the label or the guide is wrong.
    if (result) console.log(`     reason: ${result.priorityReason}`);
    failures.push(c.id);
  }
}

const score = passed / cases.length;
console.log(
  `\nScore: ${passed}/${cases.length} (${(score * 100).toFixed(0)}%)  cost: $${totalCost.toFixed(4)}`,
);
if (score < PASS_THRESHOLD) {
  console.log(`Below threshold ${PASS_THRESHOLD * 100}%`);
  process.exit(1);
}
