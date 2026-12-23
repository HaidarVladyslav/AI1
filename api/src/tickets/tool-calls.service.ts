import type Anthropic from '@anthropic-ai/sdk';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LlmService } from '../llm/llm.service.js';
import {
  FOLLOW_UP_SYSTEM_PROMPT,
  proposeSaveTicket,
  REJECT_RESULT_TEXT,
  saveTicketTool,
  type ToolProposal,
} from './save-ticket.tool.js';
import type { TicketAnalysis } from './ticket.schemas.js';
import { PendingToolCallsStore } from './pending-tool-calls.store.js';
import { type SavedTicket, TicketsRepository } from './tickets.repository.js';

export interface ApproveResult {
  ticket: SavedTicket;
  /** The model's reply after it saw the tool_result; null if that follow-up call failed. */
  reply: string | null;
}

/**
 * Week 2: the model proposes save_ticket, the user approves, and only then the backend runs it.
 * Proposing stores the pending call; approving takes it out of the store and runs it.
 */
@Injectable()
export class ToolCallsService {
  private readonly logger = new Logger('ToolCalls');

  constructor(
    private readonly llm: LlmService,
    private readonly tickets: TicketsRepository,
    private readonly pendingStore: PendingToolCallsStore,
  ) {}

  /** Asks the model for a save_ticket proposal and stores it as pending. */
  async propose(originalText: string, analysis: TicketAnalysis, signal?: AbortSignal) {
    const proposal: ToolProposal = await proposeSaveTicket(
      this.llm,
      originalText,
      analysis,
      signal,
    );
    if (proposal.type !== 'tool_proposal') return proposal;

    const stored = this.pendingStore.savePending({
      toolUseId: proposal.toolUseId,
      input: proposal.input,
      originalText,
      analysis,
      messages: proposal.messages,
    });
    return { type: 'tool_proposal' as const, id: stored.id, input: stored.input };
  }

  /**
   * Runs the approved save, then sends the tool_result back so the model can confirm.
   * The ticket is saved before the follow-up call, so a failed follow-up does not lose it.
   */
  async approve(id: string): Promise<ApproveResult> {
    const pending = this.pendingStore.takePending(id);
    if (!pending) throw new NotFoundException(`No pending tool call with id ${id}`);

    const ticket = await this.tickets.saveApproved(pending);

    const reply = await this.continueConversation(
      pending.messages,
      pending.toolUseId,
      `Saved ticket ${ticket.id}.`,
    );
    return { ticket, reply };
  }

  /**
   * The user declined the proposal: nothing is saved. The model still gets a tool_result so the
   * conversation stays valid and it can respond to the decline.
   */
  async reject(id: string): Promise<{ reply: string | null }> {
    const pending = this.pendingStore.takePending(id);
    if (!pending) throw new NotFoundException(`No pending tool call with id ${id}`);

    const reply = await this.continueConversation(
      pending.messages,
      pending.toolUseId,
      REJECT_RESULT_TEXT,
    );
    return { reply };
  }

  private async continueConversation(
    messages: Anthropic.MessageParam[],
    toolUseId: string,
    resultText: string,
  ): Promise<string | null> {
    const startedAt = Date.now();
    try {
      const message = await this.llm.client.messages.create({
        model: this.llm.model,
        max_tokens: 256,
        system: FOLLOW_UP_SYSTEM_PROMPT,
        tools: [saveTicketTool],
        messages: [
          ...messages,
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: toolUseId,
                content: resultText,
              },
            ],
          },
        ],
      });
      this.llm.recordUsage('tickets.saveContinue', message.model, message.usage, startedAt);
      return message.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('');
    } catch (err) {
      this.logger.warn(`follow-up for tool call ${toolUseId} failed: ${String(err)}`);
      return null;
    }
  }
}
