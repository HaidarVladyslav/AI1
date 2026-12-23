import { NotFoundException } from '@nestjs/common';
import type { LlmService } from '../llm/llm.service.js';
import { REJECT_RESULT_TEXT } from './save-ticket.tool.js';
import type { TicketAnalysis } from './ticket.schemas.js';
import { InMemoryTicketsRepository } from './in-memory-tickets.repository.js';
import { PendingToolCallsStore } from './pending-tool-calls.store.js';
import type { TicketsRepository } from './tickets.repository.js';
import { ToolRunnerCallsService } from './tool-runner-calls.service.js';

const analysis: TicketAnalysis = {
  summary: 'Login fails for the whole team',
  category: 'bug',
  priorityReason: 'Core feature broken for this customer',
  priority: 'high',
  sentiment: 'negative',
  suggestedActions: ['Check auth logs'],
};

const usage = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0 };

/** A fake toolRunner: yields the given messages and records whether the loop went on after each. */
function fakeRunner(messages: unknown[], finalText = 'Done.') {
  const state = { resumedAfter: [] as number[], params: undefined as unknown };
  const runner = {
    async *[Symbol.asyncIterator]() {
      for (let i = 0; i < messages.length; i++) {
        yield messages[i];
        state.resumedAfter.push(i); // reached only if the caller did not break out
      }
    },
    runUntilDone: vi.fn(async () => ({
      model: 'test',
      usage,
      content: [{ type: 'text', text: finalText }],
    })),
  };
  return { runner, state };
}

function setup(messages: unknown[] = [], finalText?: string) {
  const { runner, state } = fakeRunner(messages, finalText);
  const toolRunner = vi.fn((params: unknown) => {
    state.params = params;
    return runner;
  });
  const llm = {
    model: 'test-model',
    client: { beta: { messages: { toolRunner } } },
    recordUsage: vi.fn(),
  } as unknown as LlmService;
  const tickets = new InMemoryTicketsRepository() as unknown as TicketsRepository;
  const pendingStore = new PendingToolCallsStore();
  const service = new ToolRunnerCallsService(llm, tickets, pendingStore);
  return { service, tickets, pendingStore, toolRunner, runner, state };
}

const saveToolUse = {
  type: 'tool_use',
  id: 'toolu_9',
  name: 'save_ticket',
  input: { summary: 'Team cannot log in', category: 'bug', priority: 'urgent' },
};

describe('ToolRunnerCallsService.propose', () => {
  it('stops the loop at save_ticket so the runner never executes it', async () => {
    const { service, state } = setup([
      { model: 'test', usage, stop_reason: 'tool_use', content: [saveToolUse] },
      // If the loop went on after the proposal, this message would be reached.
      { model: 'test', usage, stop_reason: 'end_turn', content: [{ type: 'text', text: 'x' }] },
    ]);

    const result = await service.propose('Nobody can log in', analysis);

    expect(result).toMatchObject({
      type: 'tool_proposal',
      input: { summary: 'Team cannot log in', category: 'bug', priority: 'urgent' },
    });
    expect(state.resumedAfter).toEqual([]); // the loop was left at the tool_use message
  });

  it('returns the model text when it does not call save_ticket', async () => {
    const { service } = setup([
      {
        model: 'test',
        usage,
        stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'Not now.' }],
      },
    ]);

    expect(await service.propose('Hello', analysis)).toEqual({ type: 'no_tool', text: 'Not now.' });
  });

  it('rejects a save_ticket input that does not match the schema', async () => {
    const badInput = {
      type: 'tool_use',
      id: 'toolu_2',
      name: 'save_ticket',
      input: { summary: 1 },
    };
    const { service, pendingStore } = setup([
      { model: 'test', usage, stop_reason: 'tool_use', content: [badInput] },
    ]);

    const result = await service.propose('Nobody can log in', analysis);

    expect(result.type).toBe('error');
    expect(pendingStore.takePending('toolu_2')).toBeUndefined();
  });
});

describe('ToolRunnerCallsService approve and reject', () => {
  async function proposeOne(messages: unknown[] = []) {
    const ctx = setup([
      { model: 'test', usage, stop_reason: 'tool_use', content: [saveToolUse] },
      ...messages,
    ]);
    const proposal = await ctx.service.propose('Nobody can log in', analysis);
    if (proposal.type !== 'tool_proposal') throw new Error('expected a proposal');
    return { ...ctx, id: proposal.id };
  }

  it('approve saves the ticket and sends the tool_result through the runner', async () => {
    const { service, tickets, toolRunner, runner, id } = await proposeOne();

    const result = await service.approve(id);

    expect(result.ticket.analysis).toMatchObject({
      summary: 'Team cannot log in',
      priority: 'urgent',
    });
    expect(await tickets.findAll()).toHaveLength(1);
    expect(runner.runUntilDone).toHaveBeenCalledOnce();
    const params = toolRunner.mock.calls[1][0] as {
      messages: { content: unknown }[];
      max_iterations: number;
    };
    expect(params.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_9', content: `Saved ticket ${result.ticket.id}.` },
    ]);
    expect(params.max_iterations).toBe(2);
    expect(result.reply).toBe('Done.');
  });

  it('reject saves nothing and sends an error tool_result', async () => {
    const { service, tickets, toolRunner, id } = await proposeOne();

    await service.reject(id);

    expect(await tickets.findAll()).toHaveLength(0);
    const params = toolRunner.mock.calls[1][0] as { messages: { content: unknown }[] };
    expect(params.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_9',
        content: REJECT_RESULT_TEXT,
      },
    ]);
  });

  it('a decided id cannot be decided again', async () => {
    const { service, id } = await proposeOne();
    await service.reject(id);

    await expect(service.approve(id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.reject('nope')).rejects.toBeInstanceOf(NotFoundException);
  });
});
