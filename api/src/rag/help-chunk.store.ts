import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { helpChunks } from '../db/schema.js';
import type { Audience } from '../ingest/help-markdown.js';
import type { StoredChunk } from '../ingest/plan.js';

export interface ChunkRow {
  id: string;
  file: string;
  doc: string;
  audience: Audience;
  text: string;
  contentHash: string;
  embedding: number[];
}

export interface RankedChunk {
  id: string;
  doc: string;
  text: string;
  /** Cosine similarity, 1 is identical. */
  score: number;
}

/** The help chunks in Postgres (pgvector). Written by the ingestion job, read by the retriever. */
@Injectable()
export class HelpChunkStore {
  constructor(@InjectDrizzle() private readonly db: Database) {}

  storedFor(file: string): Promise<StoredChunk[]> {
    return this.db
      .select({ id: helpChunks.id, contentHash: helpChunks.contentHash })
      .from(helpChunks)
      .where(eq(helpChunks.file, file));
  }

  /** Files that have at least one stored chunk. Used to find documents that were removed. */
  async storedFiles(): Promise<string[]> {
    const rows = await this.db.selectDistinct({ file: helpChunks.file }).from(helpChunks);
    return rows.map((r) => r.file);
  }

  /** Writes one document's changes in a single transaction. */
  async apply(upserts: ChunkRow[], deleteIds: string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (deleteIds.length) {
        await tx.delete(helpChunks).where(inArray(helpChunks.id, deleteIds));
      }
      for (const row of upserts) {
        await tx
          .insert(helpChunks)
          .values(row)
          .onConflictDoUpdate({
            target: helpChunks.id,
            set: {
              file: row.file,
              doc: row.doc,
              audience: row.audience,
              text: row.text,
              contentHash: row.contentHash,
              embedding: row.embedding,
            },
          });
      }
    });
  }

  /**
   * The top k chunks by cosine similarity to the query vector, among the audiences given. The
   * audience filter is in the same query as the ranking, so a chunk the caller may not see is never
   * returned, not even as a low-ranked result.
   */
  async search(query: number[], k: number, audiences: readonly Audience[]): Promise<RankedChunk[]> {
    if (audiences.length === 0) return [];
    const literal = `[${query.join(',')}]`;
    const distance = sql`${helpChunks.embedding} <=> ${literal}::vector`;
    const rows = await this.db
      .select({
        id: helpChunks.id,
        doc: helpChunks.doc,
        text: helpChunks.text,
        distance,
      })
      .from(helpChunks)
      .where(inArray(helpChunks.audience, [...audiences]))
      .orderBy(distance)
      .limit(k);
    return rows.map((r) => ({ id: r.id, doc: r.doc, text: r.text, score: 1 - Number(r.distance) }));
  }
}
