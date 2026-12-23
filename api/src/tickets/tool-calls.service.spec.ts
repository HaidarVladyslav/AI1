import { NotFoundException } from '@nestjs/common';
import type { LlmService } from '../llm/llm.service.js';
import { REJECT_RESULT_TEXT } from './save-ticket.tool.js';
import type { TicketAnalysis } from './ticket.schemas.js';
import { InMemoryTicketsRepository } from './in-memory-tickets.repository.js';
import { PendingToolCallsStore } from './pending-tool-calls.store.js';
import type { TicketsRepository } from './tickets.repository.js';
import { ToolCallsService } from './tool-calls.service.js';

const analysis: TicketAnalysis = {
  summary: 'Login fails for the whole team',
  category: 'bug',
  priorityReason: 'Core feature broken for this customer',
  priority: 'high',
  sentiment: 'negative',
  suggestedActions: ['Check auth logs'],
};

type CreateArgs = { messages: { content: unknown }[] };

function setup(
  createImpl = vi.fn(async (_args: CreateArgs) => ({ model: 'test', usage: {}, content: [] })),
) {
  const llm = {
    model: 'test-model',
    client: { messages: { create: createImpl, stream: vi.fn() } },
    recordUsage: vi.fn(),
  } as unknown as LlmService;
  const tickets = new InMemoryTicketsRepository() as unknown as TicketsRepository;
  const pendingStore = new PendingToolCallsStore();
  const service = new ToolCallsService(llm, tickets, pendingStore);
  // Store a pending call directly: the proposal itself is covered by the model-facing tests.
  const pending = pendingStore.savePending({
    toolUseId: 'toolu_1',
    input: { summary: 'Team cannot log in', category: 'bug', priority: 'urgent' },
    originalText: 'Nobody can log in since 9am',
    analysis,
    messages: [{ role: 'user', content: 'hi' }],
  });
  return { service, tickets, pending, createImpl };
}

describe('ToolCallsService.approve', () => {
  it('saves the ticket with the approved fields and sends the tool_result back', async () => {
    const { service, tickets, pending, createImpl } = setup();

    const result = await service.approve(pending.id);

    expect(result.ticket.analysis).toMatchObject({
      summary: 'Team cannot log in',
      category: 'bug',
      priority: 'urgent',
      priorityReason: analysis.priorityReason,
    });
    expect(await tickets.findAll()).toHaveLength(1);

    const sent = createImpl.mock.calls[0][0];
    expect(sent.messages.at(-1)?.content).toEqual([
      { type: 'tool_result', tool_use_id: 'toolu_1', content: `Saved ticket ${result.ticket.id}.` },
    ]);
  });

  it('rejects an id that is unknown or was already approved', async () => {
    const { service, pending } = setup();
    await service.approve(pending.id);

    await expect(service.approve(pending.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.approve('nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('reject saves nothing and sends an error tool_result back', async () => {
    const { service, tickets, pending, createImpl } = setup();

    await service.reject(pending.id);

    expect(await tickets.findAll()).toHaveLength(0);
    const sent = createImpl.mock.calls[0][0];
    expect(sent.messages.at(-1)?.content).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 'toolu_1',
        content: REJECT_RESULT_TEXT,
      },
    ]);
  });

  it('reject rejects an id that is unknown or already decided', async () => {
    const { service, pending } = setup();
    await service.reject(pending.id);

    await expect(service.reject(pending.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.approve(pending.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps the saved ticket when the follow-up call fails', async () => {
    const { service, tickets, pending } = setup(
      vi.fn(async (_args: CreateArgs): Promise<never> => {
        throw new Error('network down');
      }),
    );

    const result = await service.approve(pending.id);

    expect(result.reply).toBeNull();
    expect(await tickets.findAll()).toHaveLength(1);
  });
});
