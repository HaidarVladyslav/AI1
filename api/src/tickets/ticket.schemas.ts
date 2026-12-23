import { z } from 'zod';

/**
 * The contract between the LLM and the rest of the app.
 * The same schema (1) constrains the model's output via structured outputs,
 * (2) validates it at runtime, and (3) gives you the TypeScript type.
 */
export const Priority = z.enum(['low', 'medium', 'high', 'urgent']);
export const Category = z.enum(['billing', 'bug', 'account', 'feature_request', 'other']);

export const TicketAnalysis = z.object({
  summary: z.string().describe('One or two sentences, neutral tone, no customer PII'),
  category: Category,
  // Reason BEFORE priority: the model writes fields in schema order, so this makes it reason first
  // and then answer, instead of picking a priority and justifying it afterwards (see NOTES.md, round 2).
  priorityReason: z.string().describe('Why this priority, citing the ticket and the guide rule'),
  priority: Priority,
  sentiment: z.enum(['positive', 'neutral', 'negative', 'angry']),
  suggestedActions: z.array(z.string()).describe('Concrete next steps for the support agent'),
});
export type TicketAnalysis = z.infer<typeof TicketAnalysis>;

// --- HTTP request bodies -------------------------------------------------

export const AnalyzeTicketBody = z.object({
  text: z.string().trim().min(10).max(20_000),
});
export type AnalyzeTicketBody = z.infer<typeof AnalyzeTicketBody>;

export const SaveTicketBody = z.object({
  originalText: z.string().min(1),
  analysis: TicketAnalysis,
});
export type SaveTicketBody = z.infer<typeof SaveTicketBody>;

// --- Stream events sent to the browser (one JSON object per line) --------

export type AnalyzeEvent =
  | { type: 'delta'; text: string }
  | { type: 'result'; analysis: TicketAnalysis; usage: import('../llm/pricing.js').UsageReport }
  | { type: 'error'; message: string };
