/**
 * Queues one sync job per help document, then exits. The API process runs the worker that does
 * the work (see HelpIngestProcessor), so start the API before or after this script.
 *
 * A document removed from content/help/ still gets a job, so its rows are deleted.
 *
 * Run: npm run ingest:help
 */
import { join } from 'node:path';
import { Queue } from 'bullmq';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { relations } from '../db/relations.js';
import { helpChunks } from '../db/schema.js';
import { HELP_INGEST_QUEUE, type HelpIngestJob } from './help-ingest.processor.js';
import { loadHelpDocuments } from './help-source.js';

try {
  process.loadEnvFile(join(import.meta.dirname, '..', '..', '.env'));
} catch {
  // no .env file - rely on the environment
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = drizzle({ client: pool, relations });
const queue = new Queue<HelpIngestJob>(HELP_INGEST_QUEUE, {
  connection: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: Number(process.env.REDIS_PORT ?? 6379),
  },
});

// Documents on disk, by content hash; documents only in the database have a null hash (removed).
const versions = new Map<string, string | null>();
for (const doc of loadHelpDocuments()) versions.set(doc.file, doc.contentHash);
for (const { file } of await db.selectDistinct({ file: helpChunks.file }).from(helpChunks)) {
  if (!versions.has(file)) versions.set(file, null);
}

for (const [file, hash] of versions) {
  await queue.add(
    'sync',
    { file },
    {
      // Same file, same content: one job at a time. Completed jobs are removed, so an edit that is
      // later reverted (A -> B -> A) is queued again instead of being skipped as a duplicate.
      jobId: `${file}-${hash ?? 'removed'}`,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: true,
      removeOnFail: 50,
    },
  );
}

console.log(`queued ${versions.size} document(s)`);
await queue.close();
await pool.end();
