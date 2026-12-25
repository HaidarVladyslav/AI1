import { Injectable } from '@angular/core';
import { readNdjson } from './ticket-api';

// Mirrors api/src/answers/answers.schemas.ts. Later: move to a shared package so they can't drift.
export interface AnswerSource {
  id: string;
  doc: string;
  text: string;
}

export interface AnswerResult {
  answer: string;
  /** Source ids the answer cites. */
  citations: string[];
  /** Every source the model was shown, in rank order. */
  sources: AnswerSource[];
}

export type AnswerEvent =
  | { type: 'delta'; text: string }
  | ({ type: 'result' } & AnswerResult & { usage: unknown })
  | { type: 'error'; message: string };

/** Cited sources first (in rank order), then the rest. */
export function splitSources(result: AnswerResult): {
  cited: AnswerSource[];
  other: AnswerSource[];
} {
  const cited = new Set(result.citations);
  return {
    cited: result.sources.filter((s) => cited.has(s.id)),
    other: result.sources.filter((s) => !cited.has(s.id)),
  };
}

/** A piece of the answer: plain text, or a citation marker for a section that was shown. */
export type AnswerPart = { kind: 'text'; text: string } | { kind: 'cite'; id: string };

/**
 * Split the answer around its [id] markers. Only markers for shown sections become citations;
 * any other bracketed text stays as plain text.
 */
export function splitAnswer(answer: string, knownIds: readonly string[]): AnswerPart[] {
  const known = new Set(knownIds);
  const parts: AnswerPart[] = [];
  let last = 0;
  for (const match of answer.matchAll(/\[([a-z]+\d+)\]/g)) {
    const [marker, id] = match;
    if (!known.has(id)) continue;
    const at = match.index ?? 0;
    if (at > last) parts.push({ kind: 'text', text: answer.slice(last, at) });
    parts.push({ kind: 'cite', id });
    last = at + marker.length;
  }
  if (last < answer.length) parts.push({ kind: 'text', text: answer.slice(last) });
  return parts;
}

@Injectable({ providedIn: 'root' })
export class AnswerApi {
  /**
   * Streams the answer as NDJSON, same as the ticket analysis. Aborting the signal closes the
   * connection, and the server then aborts the LLM call.
   */
  async *ask(question: string, signal: AbortSignal): AsyncGenerator<AnswerEvent> {
    const res = await fetch('/api/answers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
      signal,
    });
    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => null);
      const message = Array.isArray(err?.message)
        ? err.message.join(', ')
        : (err?.message ?? res.statusText);
      yield { type: 'error', message: `Request failed: ${message}` };
      return;
    }
    yield* readNdjson<AnswerEvent>(res.body);
  }
}
