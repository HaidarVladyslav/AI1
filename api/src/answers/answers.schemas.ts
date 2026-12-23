import { z } from 'zod';
import type { UsageReport } from '../llm/pricing.js';

// --- HTTP request body ---------------------------------------------------

export const AnswerBody = z.object({
  question: z.string().trim().min(3).max(2_000),
});
export type AnswerBody = z.infer<typeof AnswerBody>;

// --- Stream events sent to the browser (one JSON object per line) --------

export interface AnswerSource {
  id: string;
  doc: string;
  text: string;
}

export type AnswerEvent =
  | { type: 'delta'; text: string }
  | {
      type: 'result';
      answer: string;
      /** Source ids the answer cites. Only ids that were retrieved are kept. */
      citations: string[];
      /** Every source the model was shown, in rank order. */
      sources: AnswerSource[];
      usage: UsageReport;
    }
  | { type: 'error'; message: string };
