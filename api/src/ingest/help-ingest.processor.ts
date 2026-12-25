import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';
import { embedPassages } from '../rag/embeddings.js';
import { HelpChunkStore } from '../rag/help-chunk.store.js';
import { loadHelpDocuments } from './help-source.js';
import { planSync } from './plan.js';

export const HELP_INGEST_QUEUE = 'help-ingest';

export interface HelpIngestJob {
  /** The document to sync, e.g. "billing.md". */
  file: string;
}

export interface HelpIngestResult {
  embedded: number;
  unchanged: number;
  deleted: number;
}

/**
 * Brings one help document up to date in Postgres. Reads the file as it is now (not as it was
 * when the job was queued), embeds only what changed, and removes sections that were deleted.
 * A file that no longer exists on disk has all its rows removed.
 */
@Processor(HELP_INGEST_QUEUE)
export class HelpIngestProcessor extends WorkerHost {
  constructor(private readonly store: HelpChunkStore) {
    super();
  }

  async process(job: Job<HelpIngestJob>): Promise<HelpIngestResult> {
    const { file } = job.data;
    const document = loadHelpDocuments().find((d) => d.file === file);
    const incoming = document?.chunks ?? [];

    const plan = planSync(await this.store.storedFor(file), incoming);
    const vectors = plan.toEmbed.length ? await embedPassages(plan.toEmbed.map((c) => c.text)) : [];

    await this.store.apply(
      plan.toEmbed.map((c, i) => ({
        id: c.id,
        file,
        doc: c.doc,
        audience: c.audience,
        text: c.text,
        contentHash: c.contentHash,
        embedding: vectors[i],
      })),
      plan.toDelete,
    );

    return {
      embedded: plan.toEmbed.length,
      unchanged: plan.unchanged,
      deleted: plan.toDelete.length,
    };
  }
}
