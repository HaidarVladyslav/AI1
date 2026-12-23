import path from 'node:path';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { tickets } from '../db/schema.js';
import { relations } from '../db/relations.js';
import type { PendingToolCall } from './pending-tool-calls.store.js';
import type { TicketAnalysis } from './ticket.schemas.js';
import { TicketsRepository } from './tickets.repository.js';

/**
 * Runs against real Postgres. Set TEST_DATABASE_URL to a database you can wipe: every test
 * truncates the tickets table. It must not point at the dev database (DATABASE_URL).
 * Without it, these tests are skipped and the rest of the suite still runs.
 */
const testUrl = process.env.TEST_DATABASE_URL;

const analysis: TicketAnalysis = {
  summary: 'Login fails for the whole team',
  category: 'bug',
  priorityReason: 'Core feature broken for this customer',
  priority: 'high',
  sentiment: 'negative',
  suggestedActions: ['Check auth logs'],
};

describe.skipIf(!testUrl)('TicketsRepository on Postgres', () => {
  const db = drizzle({ connection: testUrl ?? '', relations });
  const repo = new TicketsRepository(db);

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../drizzle') });
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE tickets`);
  });

  afterAll(async () => {
    await db.$client.end();
  });

  it('saves a ticket and reads it back with the analysis intact', async () => {
    const saved = await repo.save({ originalText: 'Nobody can log in', analysis });

    const all = await repo.findAll();
    expect(all).toEqual([
      {
        id: saved.id,
        originalText: 'Nobody can log in',
        analysis,
        createdAt: expect.any(String),
      },
    ]);
    expect(new Date(all[0].createdAt).toISOString()).toBe(all[0].createdAt);
  });

  it('returns the newest ticket first', async () => {
    const first = await repo.save({ originalText: 'first ticket text', analysis });
    const second = await repo.save({ originalText: 'second ticket text', analysis });

    const ids = (await repo.findAll()).map((t) => t.id);
    expect(ids).toEqual([second.id, first.id]);
  });

  it('applies the approved fields over the analysis', async () => {
    const pending: PendingToolCall = {
      id: 'pending-1',
      toolUseId: 'toolu_1',
      input: { summary: 'Team cannot log in', category: 'account', priority: 'urgent' },
      originalText: 'Nobody can log in since 9am',
      analysis,
      messages: [],
    };

    const saved = await repo.saveApproved(pending);

    expect(saved.analysis).toMatchObject({
      summary: 'Team cannot log in',
      category: 'account',
      priority: 'urgent',
      priorityReason: analysis.priorityReason,
    });
    expect((await repo.findAll())[0].id).toBe(saved.id);
  });

  it('rejects a stored row that no longer matches the schema', async () => {
    await db.insert(tickets).values({
      originalText: 'Broken row',
      analysis: { summary: 'missing most fields' } as unknown as TicketAnalysis,
    });

    await expect(repo.findAll()).rejects.toThrow();
  });
});
