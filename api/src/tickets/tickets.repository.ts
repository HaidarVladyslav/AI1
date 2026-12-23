import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { desc } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { tickets } from '../db/schema.js';
import type { PendingToolCall } from './pending-tool-calls.store.js';
import { type SaveTicketBody, TicketAnalysis } from './ticket.schemas.js';

export interface SavedTicket {
  id: string;
  originalText: string;
  analysis: TicketAnalysis;
  createdAt: string;
}

/** Saved tickets, in Postgres. Newest first. */
@Injectable()
export class TicketsRepository {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  /**
   * Saves the ticket of an approved save_ticket call. The approved fields override the analysis;
   * the rest of the analysis (priorityReason, sentiment, ...) stays as the model wrote it.
   */
  saveApproved(pending: PendingToolCall): Promise<SavedTicket> {
    return this.save(approvedTicketBody(pending));
  }

  async save(input: SaveTicketBody): Promise<SavedTicket> {
    const [row] = await this.db
      .insert(tickets)
      .values({ originalText: input.originalText, analysis: input.analysis })
      .returning();
    return toSavedTicket(row);
  }

  async findAll(): Promise<SavedTicket[]> {
    const rows = await this.db.select().from(tickets).orderBy(desc(tickets.createdAt));
    return rows.map(toSavedTicket);
  }
}

/** The ticket body for an approved call: the approved fields override the analysis. */
export function approvedTicketBody(pending: PendingToolCall): SaveTicketBody {
  return {
    originalText: pending.originalText,
    analysis: {
      ...pending.analysis,
      summary: pending.input.summary,
      category: pending.input.category,
      priority: pending.input.priority,
    },
  };
}

function toSavedTicket(row: typeof tickets.$inferSelect): SavedTicket {
  return {
    id: row.id,
    originalText: row.originalText,
    // Re-check the stored JSON against the schema; a bad row should fail loudly, not leak out.
    analysis: TicketAnalysis.parse(row.analysis),
    createdAt: row.createdAt.toISOString(),
  };
}
