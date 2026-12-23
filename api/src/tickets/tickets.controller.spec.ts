import { EventEmitter } from 'node:events';
import Anthropic from '@anthropic-ai/sdk';
import type { Response } from 'express';
import type { LlmService } from '../llm/llm.service.js';
import { TicketAnalyzerService } from './ticket-analyzer.service.js';
import { TicketsController } from './tickets.controller.js';

const body = { text: 'Users cannot log in since this morning, we need this fixed today' };

/** The real analyzer over a fake model stream, wired into the real controller. */
function setup(stream: {
  events: () => AsyncGenerator<unknown>;
  finalMessage: () => Promise<unknown>;
}) {
  const streamCall = vi.fn((_params: unknown, _options: { signal?: AbortSignal }) =>
    Object.assign(stream.events(), { finalMessage: stream.finalMessage }),
  );
  const llm = {
    model: 'test-model',
    client: { beta: { messages: { stream: streamCall } } },
    recordUsage: vi.fn(),
  } as unknown as LlmService;
  const controller = new TicketsController(
    new TicketAnalyzerService(llm),
    {} as never,
    {} as never,
    {} as never,
  );
  return { controller, streamCall };
}

/** Reads the whole NDJSON response and returns its parsed lines. */
async function readLines(stream: ReadableStream<string>) {
  const reader = stream.getReader();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += value;
  }
  return text
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as { type: string; message?: string });
}

describe('TicketsController /analyze with bad model output', () => {
  it('sends only an error when the reply is cut off, never a result', async () => {
    async function* events() {
      yield { type: 'message_delta', delta: { stop_reason: 'max_tokens' } };
      throw new Anthropic.AnthropicError('Failed to parse structured output');
    }
    const { controller } = setup({
      events,
      finalMessage: async () => {
        throw new Error('not reached');
      },
    });

    const lines = await readLines(controller.analyze(body));

    expect(lines.map((l) => l.type)).toEqual(['error']);
    expect(lines[0].message).toContain('cut off');
  });

  it('sends only an error when the output does not match the schema', async () => {
    async function* events() {
      yield { type: 'message_delta', delta: { stop_reason: 'end_turn' } };
    }
    const { controller } = setup({
      events,
      finalMessage: async () => ({
        model: 'test-model',
        usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0 },
        stop_reason: 'end_turn',
        parsed_output: { summary: 'missing every other field' },
      }),
    });

    const lines = await readLines(controller.analyze(body));

    expect(lines.map((l) => l.type)).toEqual(['error']);
    expect(lines[0].message).toContain('does not match the schema');
  });
});

describe('TicketsController /analyze cancel', () => {
  /** A response that is still open, like a browser that has not finished reading. */
  function openResponse() {
    return Object.assign(new EventEmitter(), { writableFinished: false }) as unknown as Response & {
      writableFinished: boolean;
    };
  }

  it('aborts the model call as soon as the client disconnects', async () => {
    let releaseFirstDelta!: () => void;
    const firstDelta = new Promise<void>((resolve) => (releaseFirstDelta = resolve));
    async function* events() {
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: '{"summary"' } };
      await firstDelta; // the model is still generating
      yield { type: 'content_block_delta', delta: { type: 'text_delta', text: ':"x"' } };
    }
    const { controller, streamCall } = setup({
      events,
      finalMessage: async () => {
        throw new Error('aborted');
      },
    });
    const res = openResponse();

    const stream = controller.analyze(body, res);
    const reader = stream.getReader();
    await reader.read(); // first delta: the model call is in progress
    const signal = streamCall.mock.calls[0][1].signal as AbortSignal;
    expect(signal.aborted).toBe(false);

    res.emit('close'); // the client went away

    expect(signal.aborted).toBe(true);
    releaseFirstDelta();
  });

  it('does not abort when the response already finished', async () => {
    async function* events() {
      yield { type: 'message_delta', delta: { stop_reason: 'end_turn' } };
    }
    const { controller, streamCall } = setup({
      events,
      finalMessage: async () => {
        throw new Error('not reached');
      },
    });
    const res = openResponse();
    const stream = controller.analyze(body, res);
    await readLines(stream); // the response runs to its end, so writableFinished is set
    const signal = streamCall.mock.calls[0][1].signal as AbortSignal;

    res.writableFinished = true;
    res.emit('close');

    expect(signal.aborted).toBe(false);
  });
});
