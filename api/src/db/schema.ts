import { sql } from 'drizzle-orm';
import { jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { TicketAnalysis } from '../tickets/ticket.schemas.js';

export const tickets = pgTable('tickets', {
  id: uuid()
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  originalText: text('original_text').notNull(),
  // The whole analysis as JSON. Read back through TicketAnalysis.parse, so the Zod schema stays
  // the one source of truth for its shape.
  analysis: jsonb().$type<TicketAnalysis>().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const schema = { tickets };
