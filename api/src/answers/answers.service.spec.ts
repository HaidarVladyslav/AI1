import Anthropic from '@anthropic-ai/sdk';
import type { LlmService } from '../llm/llm.service.js';
import type { HelpRetriever, RetrievedChunk } from '../rag/help-retriever.service.js';
import { AnswersService, extractCitations, TOP_K } from './answers.service.js';

const SOURCES: RetrievedChunk[] = [
  {
    id: 'b2',
    doc: 'billing/refunds',
    text: 'Billing > Refunds. Annual plans: 14 days.',
    score: 0.9,
  },
  {
    id: 'b3',
    doc: 'billing/changing-plans',
    text: 'Billing > Changing plans. Upgrades now.',
    score: 0.5,
  },
];

/** A fake stream: yields the given events, then finalMessage() resolves to `message`. */
function makeService(
  events: () => AsyncGenerator<unknown>,
  message: { model: string; stop_reason: string; usage: unknown } = {
    model: 'test-model',
    stop_reason: 'end_turn',
    usage: { input_tokens: 10, output_tokens: 5 },
  },
) {
  const stream = Object.assign(events(), { finalMessage: vi.fn(async () => message) });
  const create = vi.fn((_request: unknown, _options?: unknown) => stream);
  const llm = {
    model: 'test-model',
    client: { messages: { stream: create } },
    recordUsage: vi.fn(() => ({ model: 'test-model' })),
  } as unknown as LlmService;
  const retriever = { search: vi.fn(async () => SOURCES) } as unknown as HelpRetriever;
  return { service: new AnswersService(llm, retriever), llm, retriever, create, stream };
}

async function collect(events: AsyncIterable<unknown>) {
  const received: unknown[] = [];
  for await (const event of events) received.push(event);
  return received;
}

const delta = (text: string) => ({
  type: 'content_block_delta',
  delta: { type: 'text_delta', text },
});

describe('extractCitations', () => {
  it('keeps only retrieved ids, without duplicates', () => {
    const answer = 'Yes, within 14 days [b2]. Upgrades are prorated [b3][b2]. See [z9].';
    expect(extractCitations(answer, ['b2', 'b3'])).toEqual(['b2', 'b3']);
  });

  it('returns nothing when the answer cites no retrieved section', () => {
    expect(extractCitations('I do not know.', ['b2'])).toEqual([]);
    expect(extractCitations('Maybe [x1].', ['b2'])).toEqual([]);
  });
});

describe('AnswersService', () => {
  it('retrieves the top sections and asks the model with them, labelled by id', async () => {
    const { service, retriever, create } = makeService(async function* () {});

    await collect(service.ask('Can I get a refund on a yearly plan?', ['public']));

    expect(retriever.search).toHaveBeenCalledWith('Can I get a refund on a yearly plan?', TOP_K, [
      'public',
    ]);
    const request = create.mock.calls[0][0] as { messages: { content: string }[] };
    expect(request.messages[0].content).toContain('<section id="b2" doc="billing/refunds">');
    expect(request.messages[0].content).toContain(
      '<question>\nCan I get a refund on a yearly plan?',
    );
  });

  it('streams deltas, then a result with cited sources and usage', async () => {
    const { service, llm } = makeService(async function* () {
      yield delta('Yes, within 14 days ');
      yield delta('[b2].');
    });

    const received = await collect(service.ask('Can I get a refund on a yearly plan?', ['public']));

    expect(received).toEqual([
      { type: 'delta', text: 'Yes, within 14 days ' },
      { type: 'delta', text: '[b2].' },
      {
        type: 'result',
        answer: 'Yes, within 14 days [b2].',
        citations: ['b2'],
        sources: [
          { id: 'b2', doc: 'billing/refunds', text: SOURCES[0].text },
          { id: 'b3', doc: 'billing/changing-plans', text: SOURCES[1].text },
        ],
        usage: { model: 'test-model' },
      },
    ]);
    expect(llm.recordUsage).toHaveBeenCalledWith(
      'answers.ask',
      'test-model',
      { input_tokens: 10, output_tokens: 5 },
      expect.any(Number),
    );
  });

  it('reports a cut-off answer instead of returning a partial result', async () => {
    const { service } = makeService(
      async function* () {
        yield delta('Yes, within');
      },
      {
        model: 'test-model',
        stop_reason: 'max_tokens',
        usage: { input_tokens: 1, output_tokens: 600 },
      },
    );

    const received = await collect(service.ask('Can I get a refund?', ['public']));

    expect(received.at(-1)).toEqual({
      type: 'error',
      message: 'The answer was cut off (max_tokens). Ask a shorter question.',
    });
  });

  it('maps a rate limit from the provider to a friendly error', async () => {
    // The provider fails before any token arrives, so the generator never yields.
    // eslint-disable-next-line require-yield
    const { service } = makeService(async function* () {
      throw new Anthropic.RateLimitError(429, undefined, 'slow down', new Headers());
    });

    const received = await collect(service.ask('Can I get a refund?', ['public']));

    expect(received).toEqual([
      { type: 'error', message: 'Rate limited by the LLM provider. Try again in a moment.' },
    ]);
  });
});
