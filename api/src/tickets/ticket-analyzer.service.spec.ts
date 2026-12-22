import Anthropic from '@anthropic-ai/sdk';
import type { LlmService } from '../llm/llm.service.js';
import { TicketAnalyzerService } from './ticket-analyzer.service.js';

function makeService(fakeEvents: () => AsyncGenerator<unknown>, finalMessage = vi.fn()) {
  const fakeStream = Object.assign(fakeEvents(), { finalMessage });
  const llm = {
    model: 'test-model',
    client: { beta: { messages: { stream: vi.fn(() => fakeStream) } } },
    recordUsage: vi.fn(),
  } as unknown as LlmService;
  return { service: new TicketAnalyzerService(llm), llm, fakeStream };
}

async function collect(events: AsyncIterable<unknown>) {
  const received: unknown[] = [];
  for await (const event of events) {
    received.push(event);
  }
  return received;
}

describe('TicketAnalyzerService', () => {
  it('reports max_tokens when the SDK fails to parse a cut-off reply', async () => {
    // ── ARRANGE: build the fake world ──────────────────────────────
    async function* fakeEvents() {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '{"summary": "Us' } };
      yield { type: 'message_delta', delta: { stop_reason: 'max_tokens' } };
      throw new Anthropic.AnthropicError('Failed to parse structured output');
    }

    const { service, llm, fakeStream } = makeService(fakeEvents);

    // ── ACT: run the code under test ──────────────────────────────
    const received = await collect(service.analyze('Users cannot log in since this morning'));

    // ── ASSERT: check what came out ────────────────────────────────
    expect(received).toEqual([
      { type: 'delta', text: '{"summary": "Us' },
      { type: 'error', message: 'The analysis was cut off (max_tokens). Try a shorter ticket.' },
    ]);
    expect(fakeStream.finalMessage).not.toHaveBeenCalled(); // the loop threw before reaching it
    expect(llm.recordUsage).not.toHaveBeenCalled();
  });

  it('reports a refusal when the model declines to answer', async () => {
    async function* fakeEvents() {
      yield { type: 'message_delta', delta: { stop_reason: 'refusal' } };
      throw new Anthropic.AnthropicError('Failed to parse structured output');
    }
    const { service, llm, fakeStream } = makeService(fakeEvents);

    // ── ACT: run the code under test ──────────────────────────────
    const received = await collect(service.analyze('Users cannot log in since this morning'));

    // ── ASSERT: check what came out ────────────────────────────────
    expect(received).toEqual([
      { type: 'error', message: 'The model declined to analyze this ticket.' },
    ]);
    expect(fakeStream.finalMessage).not.toHaveBeenCalled(); // the loop threw before reaching it
    expect(llm.recordUsage).not.toHaveBeenCalled();
  });

  it('reports schema_enforcement_failed when the SDK cannot parse the output', async () => {
    async function* fakeEvents() {
      yield { type: 'message_delta', delta: { stop_reason: 'schema_enforcement_failed' } };
      throw new Anthropic.AnthropicError('Failed to parse structured output');
    }
    const { service, llm, fakeStream } = makeService(fakeEvents);

    // ── ACT: run the code under test ──────────────────────────────
    const received = await collect(service.analyze('Users cannot log in since this morning'));

    // ── ASSERT: check what came out ────────────────────────────────
    expect(received).toEqual([
      { type: 'error', message: 'The model returned an invalid format. Please try again.' },
    ]);
    expect(fakeStream.finalMessage).not.toHaveBeenCalled(); // the loop threw before reaching it
    expect(llm.recordUsage).not.toHaveBeenCalled();
  });

  it('discards output flagged schema_enforcement_failed even if it parses', async () => {
    async function* fakeEvents() {
      yield { type: 'message_delta', delta: { stop_reason: 'schema_enforcement_failed' } };
    }

    const analysis = {
      summary: 'Users cannot log in',
      category: 'bug',
      priority: 'urgent',
      priorityReason: 'All users blocked',
      sentiment: 'negative',
      suggestedActions: ['Check auth service'],
    };

    const finalMessage = vi.fn().mockResolvedValue({
      stop_reason: 'schema_enforcement_failed',
      model: 'test-model',
      usage: { input_tokens: 100, output_tokens: 50 },
      parsed_output: analysis,
    });

    const { service } = makeService(fakeEvents, finalMessage);

    // ── ACT: run the code under test ──────────────────────────────
    const received = await collect(service.analyze('Users cannot log in since this morning'));

    // ── ASSERT: check what came out ────────────────────────────────
    expect(received).toEqual([
      { type: 'error', message: 'The model returned an invalid format. Please try again.' },
    ]);
  });

  it('returns the analysis when the model finishes normally', async () => {
    // A valid TicketAnalysis, so the Zod check in the service passes.
    const analysis = {
      summary: 'Users cannot log in',
      category: 'bug',
      priority: 'urgent',
      priorityReason: 'All users blocked',
      sentiment: 'negative',
      suggestedActions: ['Check auth service'],
    };
    // Happy path: some text, a normal stop reason, and NO throw, so the loop ends normally.
    async function* fakeEvents() {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '{"summary": "Us' } };
      yield { type: 'message_delta', delta: { stop_reason: 'end_turn' } };
    }
    const finalMessage = vi.fn().mockResolvedValue({
      stop_reason: 'end_turn',
      model: 'test-model',
      usage: { input_tokens: 100, output_tokens: 50 },
      parsed_output: analysis,
    });
    const { service, llm } = makeService(fakeEvents, finalMessage);

    const received = await collect(service.analyze('Users cannot log in since this morning'));

    expect(received).toEqual([
      { type: 'delta', text: '{"summary": "Us' },
      { type: 'result', analysis, usage: undefined }, // usage: the fake recordUsage returns nothing
    ]);
    expect(finalMessage).toHaveBeenCalledOnce();
    expect(llm.recordUsage).toHaveBeenCalledOnce();
  });

  it('stays silent when the user cancels', async () => {
    async function* fakeEvents() {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '{"summary": "Us' } };
      throw new Anthropic.APIUserAbortError();
    }
    const { service, llm } = makeService(fakeEvents);
    const controller = new AbortController();
    controller.abort();

    const received = await collect(
      service.analyze('Users cannot log in since this morning', controller.signal),
    );

    expect(llm.client.beta.messages.stream).toHaveBeenCalledWith(expect.anything(), {
      signal: controller.signal,
    });

    expect(received).toEqual([{ type: 'delta', text: '{"summary": "Us' }]);
  });

  it('rethrows unexpected errors instead of hiding them', async () => {
    async function* fakeEvents() {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '{"summary": "Us' } };
      throw new Error('boom');
    }
    const { service } = makeService(fakeEvents);

    await expect(
      collect(service.analyze('Users cannot log in since this morning')),
    ).rejects.toThrow('boom');
  });
});
