import { createHash } from 'node:crypto';
import type { HelpChunk } from './help-markdown.js';

/** A chunk with the hash of what gets embedded: its doc and its text. */
export interface HashedChunk extends HelpChunk {
  contentHash: string;
}

export interface StoredChunk {
  id: string;
  contentHash: string;
}

export interface SyncPlan {
  /** New chunks, and chunks whose text or doc changed. These get embedded. */
  toEmbed: HashedChunk[];
  /** Chunks already stored with the same hash. Nothing to do. */
  unchanged: number;
  /** Stored chunks that are no longer in the document. */
  toDelete: string[];
}

/** Everything stored about a chunk, except its embedding. A change to any of it is a change. */
export function hashChunk(chunk: HelpChunk): string {
  return createHash('sha256')
    .update(`${chunk.doc}\n${chunk.audience}\n${chunk.text}`)
    .digest('hex');
}

/**
 * Compares one document's stored chunks with its current ones. Only what changed is embedded,
 * so re-running the ingestion on an unchanged document costs nothing.
 */
export function planSync(stored: StoredChunk[], incoming: HelpChunk[]): SyncPlan {
  const storedHash = new Map(stored.map((s) => [s.id, s.contentHash]));
  const incomingIds = new Set(incoming.map((c) => c.id));

  const toEmbed: HashedChunk[] = [];
  let unchanged = 0;
  for (const chunk of incoming) {
    const contentHash = hashChunk(chunk);
    if (storedHash.get(chunk.id) === contentHash) unchanged++;
    else toEmbed.push({ ...chunk, contentHash });
  }
  const toDelete = stored.filter((s) => !incomingIds.has(s.id)).map((s) => s.id);
  return { toEmbed, unchanged, toDelete };
}
