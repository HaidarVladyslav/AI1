import type { PendingToolCall } from './pending-tool-calls.store.js';
import type { SaveTicketBody } from './ticket.schemas.js';
import { approvedTicketBody, type SavedTicket } from './tickets.repository.js';

/**
 * Test double with the same methods as TicketsRepository, kept in memory, so the unit tests
 * of the tool services need no Postgres. The real repository is covered by tickets.repository.spec.ts.
 */
export class InMemoryTicketsRepository {
  private readonly tickets: SavedTicket[] = [];

  saveApproved(pending: PendingToolCall): Promise<SavedTicket> {
    return this.save(approvedTicketBody(pending));
  }

  save(input: SaveTicketBody): Promise<SavedTicket> {
    const ticket: SavedTicket = {
      id: crypto.randomUUID(),
      ...input,
      createdAt: new Date().toISOString(),
    };
    this.tickets.unshift(ticket);
    return Promise.resolve(ticket);
  }

  findAll(): Promise<SavedTicket[]> {
    return Promise.resolve([...this.tickets]);
  }
}
