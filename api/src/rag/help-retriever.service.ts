import { Injectable } from '@nestjs/common';
import { embedPassages, embedQuery } from './embeddings.js';
import { HELP_CHUNKS, type HelpChunk } from './help-corpus.js';

export interface RetrievedChunk extends HelpChunk {
  score: number;
}

/**
 * Naive RAG: every chunk is embedded once and every question is embedded on arrival; the
 * chunks are ranked by cosine similarity. This is the retriever the retrieval eval picked
 * (see NOTES.md, 90-question entry).
 */
@Injectable()
export class HelpRetriever {
  // Embedded on first use, not at startup: loading the model takes seconds.
  private passages?: Promise<number[][]>;

  private ready(): Promise<number[][]> {
    this.passages ??= embedPassages(HELP_CHUNKS.map((c) => c.text)).catch((err: unknown) => {
      this.passages = undefined; // let the next request try again
      throw err;
    });
    return this.passages;
  }

  async search(query: string, k: number): Promise<RetrievedChunk[]> {
    const [passages, q] = await Promise.all([this.ready(), embedQuery(query)]);
    return HELP_CHUNKS.map((chunk, i) => ({ ...chunk, score: dot(q, passages[i]) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}

// Vectors are normalised, so the dot product is the cosine similarity.
function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
