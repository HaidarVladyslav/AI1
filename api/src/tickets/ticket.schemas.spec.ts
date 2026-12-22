import { AnalyzeTicketBody, TicketAnalysis } from './ticket.schemas.js';

describe('ticket schemas', () => {
  it('accepts a well-formed analysis', () => {
    const ok = TicketAnalysis.safeParse({
      summary: 'Users cannot log in',
      category: 'bug',
      priority: 'urgent',
      priorityReason: 'All users blocked',
      sentiment: 'negative',
      suggestedActions: ['Check auth service'],
    });
    expect(ok.success).toBe(true);
  });

  it('rejects an unknown priority', () => {
    const bad = TicketAnalysis.safeParse({
      summary: 's',
      category: 'bug',
      priority: 'critical',
      priorityReason: 'r',
      sentiment: 'neutral',
      suggestedActions: [],
    });
    expect(bad.success).toBe(false);
  });

  it('rejects a too-short ticket body', () => {
    expect(AnalyzeTicketBody.safeParse({ text: 'hi' }).success).toBe(false);
  });
});
