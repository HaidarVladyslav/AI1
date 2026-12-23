import { Injectable } from '@angular/core';

// Mirrors api/src/tickets/ticket.schemas.ts. Later: move to a shared package so they can't drift.
export interface TicketAnalysis {
  summary: string;
  category: 'billing' | 'bug' | 'account' | 'feature_request' | 'other';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  priorityReason: string;
  sentiment: 'positive' | 'neutral' | 'negative' | 'angry';
  suggestedActions: string[];
}

export interface UsageReport {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  latencyMs: number;
  costUsd: number | null;
}

export type AnalyzeEvent =
  | { type: 'delta'; text: string }
  | { type: 'result'; analysis: TicketAnalysis; usage: UsageReport }
  | { type: 'error'; message: string };

export interface SavedTicket {
  id: string;
  originalText: string;
  analysis: TicketAnalysis;
  createdAt: string;
}

/** The fields the model proposes to save (the save_ticket tool input). */
export interface ProposedSave {
  summary: string;
  category: TicketAnalysis['category'];
  priority: TicketAnalysis['priority'];
}

export type ProposeResult =
  | { type: 'tool_proposal'; id: string; input: ProposedSave }
  | { type: 'no_tool'; text: string }
  | { type: 'error'; message: string };

export interface ApproveResult {
  ticket: SavedTicket;
  reply: string | null;
}

export interface RejectResult {
  reply: string | null;
}

/** Reads the server's message from an error response, falling back to the status. */
async function errorMessage(res: Response, fallback: string): Promise<string> {
  if (res.status === 404) return 'This proposal is no longer pending, so nothing was saved again.';
  const body = await res.json().catch(() => null);
  const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
  return `${fallback} (${message ?? res.status})`;
}

/**
 * Reads a newline-delimited JSON stream. A network chunk can end mid-line,
 * so keep the unfinished tail in a buffer until the rest arrives.
 */
export async function* readNdjson<T>(body: ReadableStream<Uint8Array>): AsyncGenerator<T> {
  const reader = body.getReader();
  // stream: true keeps a multi-byte character that is split across chunks intact.
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.trim()) yield JSON.parse(line) as T;
      }
    }
    if (buffer.trim()) yield JSON.parse(buffer) as T;
  } finally {
    reader.releaseLock();
  }
}

@Injectable({ providedIn: 'root' })
export class TicketApi {
  /**
   * fetch + ReadableStream instead of EventSource: EventSource can only do GET and
   * can't send headers, and this endpoint needs a POST body (and later a JWT).
   * Aborting the signal closes the connection, and the server then aborts the LLM call.
   */
  async *analyze(text: string, signal: AbortSignal): AsyncGenerator<AnalyzeEvent> {
    const res = await fetch('/api/tickets/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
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
    yield* readNdjson<AnalyzeEvent>(res.body);
  }

  /** Asks the model to propose a save_ticket call. Nothing is saved by this. */
  async propose(originalText: string, analysis: TicketAnalysis): Promise<ProposeResult> {
    const res = await fetch('/api/tickets/tool-calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ originalText, analysis }),
    });
    if (!res.ok) throw new Error(await errorMessage(res, 'Proposing a save failed'));
    return res.json();
  }

  /** The user approved the proposal: the server saves the ticket and returns the model's reply. */
  async approve(id: string): Promise<ApproveResult> {
    const res = await fetch(`/api/tickets/tool-calls/${id}/approve`, { method: 'POST' });
    if (!res.ok) throw new Error(await errorMessage(res, 'Saving failed'));
    return res.json();
  }

  /** The user rejected the proposal: nothing is saved. */
  async reject(id: string): Promise<RejectResult> {
    const res = await fetch(`/api/tickets/tool-calls/${id}/reject`, { method: 'POST' });
    if (!res.ok) throw new Error(await errorMessage(res, 'Rejecting failed'));
    return res.json();
  }

  async list(): Promise<SavedTicket[]> {
    const res = await fetch('/api/tickets');
    if (!res.ok) throw new Error(`Load failed: ${res.status}`);
    return res.json();
  }
}
