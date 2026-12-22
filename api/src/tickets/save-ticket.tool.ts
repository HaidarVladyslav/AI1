/**
 * WEEK 2 EXERCISE - tool use with human approval.
 *
 * Goal: instead of the UI always offering "Save", let the model decide to propose
 * a `save_ticket` call. The backend must NOT run it directly: it streams the proposed
 * call to Angular, the user approves or rejects, and only then the backend executes it
 * and sends a tool_result back to the model.
 *
 * Steps:
 *  1. Write the manual loop yourself first (no Tool Runner): call messages.stream with
 *     `tools: [saveTicketTool]`, check stop_reason === 'tool_use', find the tool_use block.
 *  2. Validate block.input with SaveTicketInput.safeParse - never trust model output.
 *  3. Persist the pending call (id, input) and emit { type: 'tool_proposal', ... } to the UI.
 *  4. New endpoint POST /api/tickets/tool-calls/:id/approve executes it and continues the
 *     conversation with { type: 'tool_result', tool_use_id, content }.
 *     On reject, send a tool_result with is_error: true and content "User declined".
 *  5. Then try the same with client.beta.messages.toolRunner + betaZodTool and compare.
 *
 * Gotchas for the current models (claude-opus-5-5):
 *  - tool_choice { type: 'any' | 'tool' } returns 400. Use 'auto' and say in the prompt
 *    which tool to use; keep `strict: true` so the input always matches the schema.
 *  - With strict: true, the JSON schema needs additionalProperties: false and `required`.
 *
 * Docs: https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview
 */
import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { Category, Priority } from './ticket.schemas.js';

export const SaveTicketInput = z.object({
  summary: z.string(),
  category: Category,
  priority: Priority,
});

export const saveTicketTool: Anthropic.Tool = {
  name: 'save_ticket',
  description:
    'Save a triaged support ticket to the ticket system. Only call this once the analysis is complete. ' +
    'A human will review the call before it runs.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      category: { type: 'string', enum: Category.options },
      priority: { type: 'string', enum: Priority.options },
    },
    required: ['summary', 'category', 'priority'],
    additionalProperties: false,
  },
};
