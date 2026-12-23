import { TicketApi } from './ticket-api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('TicketApi approval calls', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('propose posts the analysis to tool-calls and returns the proposal', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse({
        type: 'tool_proposal',
        id: 'p1',
        input: { summary: 'Login broken', category: 'bug', priority: 'urgent' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await new TicketApi().propose('text', {} as never);

    expect(fetchMock.mock.calls[0][0]).toBe('/api/tickets/tool-calls');
    expect(result).toMatchObject({ type: 'tool_proposal', id: 'p1' });
  });

  it('approve reports a missing proposal in plain words', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 404 })),
    );

    await expect(new TicketApi().approve('gone')).rejects.toThrow(
      'This proposal is no longer pending, so nothing was saved again.',
    );
  });

  it('reject returns the model reply and hits the reject route', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () =>
      jsonResponse({ reply: 'Okay, not saved.' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await new TicketApi().reject('p2');

    expect(fetchMock.mock.calls[0][0]).toBe('/api/tickets/tool-calls/p2/reject');
    expect(result).toEqual({ reply: 'Okay, not saved.' });
  });
});
