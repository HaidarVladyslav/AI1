import { randomUUID } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import { Injectable } from '@nestjs/common';
import type { SaveTicketInput } from './save-ticket.tool.js';
import type { TicketAnalysis } from './ticket.schemas.js';

/** A save_ticket call the model proposed and the user has not decided on yet. */
export interface PendingToolCall {
  id: string;
  toolUseId: string;
  input: SaveTicketInput;
  originalText: string;
  analysis: TicketAnalysis;
  messages: Anthropic.MessageParam[];
}

/**
 * Pending proposals stay in memory on purpose: they are short-lived conversation state, not
 * saved tickets. Only approved tickets are written to Postgres (see TicketsRepository).
 */
@Injectable()
export class PendingToolCallsStore {
  private readonly pending = new Map<string, PendingToolCall>();

  savePending(call: Omit<PendingToolCall, 'id'>): PendingToolCall {
    const stored: PendingToolCall = { id: randomUUID(), ...call };
    this.pending.set(stored.id, stored);
    return stored;
  }

  /** Removes and returns the pending call, so a second approve of the same id finds nothing. */
  takePending(id: string): PendingToolCall | undefined {
    const call = this.pending.get(id);
    this.pending.delete(id);
    return call;
  }
}
