import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { SaveTicketBody, TicketAnalysis } from './ticket.schemas.js';

export interface SavedTicket {
  id: string;
  originalText: string;
  analysis: TicketAnalysis;
  createdAt: string;
}

/** In-memory for Phase 1. Phase 2 replaces this with Postgres (the docker-compose db). */
@Injectable()
export class TicketsRepository {
  private readonly tickets: SavedTicket[] = [];

  save(input: SaveTicketBody): SavedTicket {
    const ticket: SavedTicket = { id: randomUUID(), ...input, createdAt: new Date().toISOString() };
    this.tickets.unshift(ticket);
    return ticket;
  }

  findAll(): SavedTicket[] {
    return [...this.tickets];
  }
}
