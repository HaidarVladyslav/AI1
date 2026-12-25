import { Injectable } from '@nestjs/common';
import { HelpChunkStore, type RankedChunk } from './help-chunk.store.js';
import { embedQuery } from './embeddings.js';

export type RetrievedChunk = RankedChunk;

/**
 * Naive RAG over the Postgres index: the question is embedded on arrival and the chunks are ranked
 * by cosine similarity in pgvector. The chunks were embedded when the ingestion job stored them.
 * This is the retriever the retrieval eval picked (see NOTES.md, 90-question entry).
 */
@Injectable()
export class HelpRetriever {
  constructor(private readonly store: HelpChunkStore) {}

  async search(query: string, k: number): Promise<RetrievedChunk[]> {
    return this.store.search(await embedQuery(query), k);
  }
}
