import { sql } from 'drizzle-orm';
import { customType, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { TicketAnalysis } from '../tickets/ticket.schemas.js';

/** pgvector column. The driver sends and reads vectors as text: "[0.1,0.2,...]". */
export const vector384 = customType<{ data: number[]; driverData: string }>({
  dataType: () => 'vector(384)',
  toDriver: (value) => `[${value.join(',')}]`,
  fromDriver: (value) => JSON.parse(value) as number[],
});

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

/**
 * One row per help-center section. `file` is the document it came from, so a changed document can
 * replace its own rows. `content_hash` lets an unchanged section skip re-embedding.
 */
export const helpChunks = pgTable('help_chunks', {
  id: text().primaryKey(),
  file: text().notNull(),
  doc: text().notNull(),
  // 'public' or 'staff'. Searches filter on this before they rank (see HelpChunkStore.search).
  audience: text().notNull().default('public'),
  text: text().notNull(),
  contentHash: text('content_hash').notNull(),
  embedding: vector384('embedding').notNull(),
});

/** Accounts that can sign in. role: "customer", "staff" or "admin" (see src/auth). */
export const users = pgTable('users', {
  id: uuid()
    .primaryKey()
    .default(sql`gen_random_uuid()`),
  email: text().notNull().unique(),
  name: text().notNull(),
  role: text().notNull(),
  passwordHash: text('password_hash').notNull(),
});

export const schema = { tickets, helpChunks, users };
