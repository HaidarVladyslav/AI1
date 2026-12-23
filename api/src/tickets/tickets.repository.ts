import { randomUUID } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import { Injectable } from '@nestjs/common';
import type { SaveTicketInput } from './save-ticket.tool.js';
import type { SaveTicketBody, TicketAnalysis } from './ticket.schemas.js';

export interface SavedTicket {
  id: string;
  originalText: string;
  analysis: TicketAnalysis;
  createdAt: string;
}

/** A save_ticket call the model proposed and the user has not decided on yet. */
export interface PendingToolCall {
  id: string;
  toolUseId: string;
  input: SaveTicketInput;
  originalText: string;
  analysis: TicketAnalysis;
  messages: Anthropic.MessageParam[];
}

/** In-memory for Phase 1. Phase 2 replaces this with Postgres (the docker-compose db). */
@Injectable()
export class TicketsRepository {
  private readonly tickets: SavedTicket[] = [];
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

  /**
   * Saves the ticket of an approved save_ticket call. The approved fields override the analysis;
   * the rest of the analysis (priorityReason, sentiment, ...) stays as the model wrote it.
   */
  saveApproved(pending: PendingToolCall): SavedTicket {
    return this.save({
      originalText: pending.originalText,
      analysis: {
        ...pending.analysis,
        summary: pending.input.summary,
        category: pending.input.category,
        priority: pending.input.priority,
      },
    });
  }

  save(input: SaveTicketBody): SavedTicket {
    const ticket: SavedTicket = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
    this.tickets.unshift(ticket);
    return ticket;
  }

  findAll(): SavedTicket[] {
    return [...this.tickets];
  }
}
