import type Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { LlmService } from '../llm/llm.service.js';
import {
  FOLLOW_UP_SYSTEM_PROMPT,
  REJECT_RESULT_TEXT,
  SAVE_TICKET_SYSTEM_PROMPT,
  SaveTicketInput,
  saveTicketTool,
} from './save-ticket.tool.js';
import type { TicketAnalysis } from './ticket.schemas.js';
import { type PendingToolCall, PendingToolCallsStore } from './pending-tool-calls.store.js';
import { type SavedTicket, TicketsRepository } from './tickets.repository.js';

/**
 * The same tool as save-ticket.tool.ts, as a runnable tool for toolRunner.
 * Its run() is a guard, not the save: the runner must never execute save_ticket, because
 * that would skip the user's approval. propose() stops the loop before this runs, and
 * approve() saves the ticket itself.
 */
const saveTicketRunnable = betaZodTool({
  name: saveTicketTool.name,
  description: saveTicketTool.description ?? '',
  inputSchema: SaveTicketInput,
  strict: true,
  run: () => {
    throw new Error('save_ticket needs the user to approve it first');
  },
});

export interface RunnerApproveResult {
  ticket: SavedTicket;
  reply: string | null;
}

/**
 * Week 2, the second version: the same propose / approve / reject flow as ToolCallsService,
 * but the tool loop is run by client.beta.messages.toolRunner instead of written by hand.
 */
@Injectable()
export class ToolRunnerCallsService {
  private readonly logger = new Logger('ToolRunnerCalls');

  constructor(
    private readonly llm: LlmService,
    private readonly tickets: TicketsRepository,
    private readonly pendingStore: PendingToolCallsStore,
  ) {}

  /**
   * Runs the loop until the model proposes save_ticket, then stops before the runner executes it.
   * The break is what gates the tool: the runner runs tools only after the loop body resumes.
   */
  async propose(originalText: string, analysis: TicketAnalysis) {
    const startedAt = Date.now();
    const userMessage: Anthropic.MessageParam = {
      role: 'user',
      content: `<ticket>\n${originalText}\n</ticket>\n<analysis>\n${JSON.stringify(analysis)}\n</analysis>`,
    };
    const runner = this.llm.client.beta.messages.toolRunner({
      model: this.llm.model,
      max_tokens: 1024,
      tools: [saveTicketRunnable],
      system: SAVE_TICKET_SYSTEM_PROMPT,
      messages: [userMessage],
      thread: false,
    });

    let text = '';
    for await (const message of runner) {
      this.llm.recordUsage('tickets.runnerPropose', message.model, message.usage, startedAt);
      const block = message.content.find(
        (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use' && b.name === saveTicketTool.name,
      );
      if (!block) {
        text = message.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
        continue;
      }

      // Never trust model output: validate before anything reaches the UI.
      const parsed = SaveTicketInput.safeParse(block.input);
      if (!parsed.success) {
        return {
          type: 'error' as const,
          message: 'The proposed save_ticket input did not match the schema.',
        };
      }
      const stored = this.pendingStore.savePending({
        toolUseId: block.id,
        input: parsed.data,
        originalText,
        analysis,
        // The beta and stable block types differ only in server-tool variants this call never gets,
        // so the text and tool_use blocks are the same at runtime.
        messages: [
          userMessage,
          {
            role: 'assistant',
            content: message.content as unknown as Anthropic.ContentBlockParam[],
          },
        ],
      });
      // Leaving the loop here means the runner never runs save_ticket.
      return { type: 'tool_proposal' as const, id: stored.id, input: stored.input };
    }
    return { type: 'no_tool' as const, text };
  }

  /** Saves the ticket, then lets the runner send the tool_result and the model's reply. */
  async approve(id: string): Promise<RunnerApproveResult> {
    const pending = this.pendingStore.takePending(id);
    if (!pending) throw new NotFoundException(`No pending tool call with id ${id}`);

    const ticket = await this.tickets.saveApproved(pending);
    const reply = await this.continueWith(pending, `Saved ticket ${ticket.id}.`);
    return { ticket, reply };
  }

  /** Nothing is saved. The model gets a tool_result saying the save was declined. */
  async reject(id: string): Promise<{ reply: string | null }> {
    const pending = this.pendingStore.takePending(id);
    if (!pending) throw new NotFoundException(`No pending tool call with id ${id}`);

    const reply = await this.continueWith(pending, REJECT_RESULT_TEXT);
    return { reply };
  }

  private async continueWith(pending: PendingToolCall, resultText: string): Promise<string | null> {
    const startedAt = Date.now();
    try {
      const runner = this.llm.client.beta.messages.toolRunner({
        model: this.llm.model,
        max_tokens: 256,
        system: FOLLOW_UP_SYSTEM_PROMPT,
        tools: [saveTicketRunnable],
        messages: [
          ...pending.messages,
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                tool_use_id: pending.toolUseId,
                content: resultText,
              },
            ],
          },
        ],
        thread: false,
        // The follow-up only confirms; if the model asks for save_ticket again, stop after one more turn.
        max_iterations: 2,
      });
      const final = await runner.runUntilDone();
      this.llm.recordUsage('tickets.runnerContinue', final.model, final.usage, startedAt);
      return final.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
    } catch (err) {
      this.logger.warn(
        `runner follow-up for tool call ${pending.toolUseId} failed: ${String(err)}`,
      );
      return null;
    }
  }
}
