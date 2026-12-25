import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { HelpChunk } from './help-markdown.js';
import { parseHelpMarkdown } from './help-markdown.js';

/** Where the help documents live, relative to the api folder. */
export const HELP_DIR = join(import.meta.dirname, '..', '..', 'content', 'help');

export interface HelpDocument {
  /** File name, e.g. "billing.md". The unit of ingestion: one job per file. */
  file: string;
  /** Hash of the file content, so a job can be skipped when nothing changed. */
  contentHash: string;
  chunks: HelpChunk[];
}

/** Reads and parses every help document in the folder. Throws on duplicate chunk ids. */
export function loadHelpDocuments(dir = HELP_DIR): HelpDocument[] {
  const seen = new Set<string>();
  return readdirSync(dir)
    .filter((file) => file.endsWith('.md'))
    .sort()
    .map((file) => {
      const source = readFileSync(join(dir, file), 'utf8');
      const chunks = parseHelpMarkdown(source);
      for (const chunk of chunks) {
        if (seen.has(chunk.id)) throw new Error(`duplicate chunk id ${chunk.id} in ${file}`);
        seen.add(chunk.id);
      }
      return { file, contentHash: sha256(source), chunks };
    });
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
