import { readNdjson } from './ticket-api';
import { type AnswerResult, splitAnswer, splitSources } from './answer-api';

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      chunks.forEach((chunk) => c.enqueue(enc.encode(chunk)));
      c.close();
    },
  });
}

const RESULT: AnswerResult = {
  answer: 'Yes, within 14 days [b2].',
  citations: ['b2'],
  sources: [
    { id: 'b4', doc: 'billing/failed-payments', text: 'Failed payments.' },
    { id: 'b2', doc: 'billing/refunds', text: 'Refunds.' },
    { id: 'b3', doc: 'billing/changing-plans', text: 'Changing plans.' },
  ],
};

describe('splitAnswer', () => {
  it('splits the answer around markers for shown sections', () => {
    expect(splitAnswer('Yes, within 14 days [b2]. Upgrades [b3][b2].', ['b2', 'b3'])).toEqual([
      { kind: 'text', text: 'Yes, within 14 days ' },
      { kind: 'cite', id: 'b2' },
      { kind: 'text', text: '. Upgrades ' },
      { kind: 'cite', id: 'b3' },
      { kind: 'cite', id: 'b2' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('keeps markers for sections that were not shown as plain text', () => {
    expect(splitAnswer('See [z9] for details.', ['b2'])).toEqual([
      { kind: 'text', text: 'See [z9] for details.' },
    ]);
  });

  it('returns one text part for an answer with no markers', () => {
    expect(splitAnswer('I do not know.', ['b2'])).toEqual([
      { kind: 'text', text: 'I do not know.' },
    ]);
  });
});

describe('splitSources', () => {
  it('puts cited sources first, keeping the rank order inside each group', () => {
    const { cited, other } = splitSources(RESULT);

    expect(cited.map((s) => s.id)).toEqual(['b2']);
    expect(other.map((s) => s.id)).toEqual(['b4', 'b3']);
  });

  it('returns every source as not cited when the answer cites none', () => {
    const { cited, other } = splitSources({ ...RESULT, citations: [] });

    expect(cited).toEqual([]);
    expect(other).toHaveLength(3);
  });
});

describe('answer stream', () => {
  it('parses deltas and a result that arrive split across chunks', async () => {
    const events: unknown[] = [];
    for await (const event of readNdjson(
      streamOf(
        '{"type":"delta","text":"Yes"}\n{"type":"del',
        'ta","text":", [b2]."}\n',
        '{"type":"result","answer":"Yes, [b2].","citations":["b2"],"sources":[],"usage":{}}\n',
      ),
    )) {
      events.push(event);
    }

    expect(events.map((e) => (e as { type: string }).type)).toEqual(['delta', 'delta', 'result']);
    expect((events[1] as { text: string }).text).toBe(', [b2].');
  });
});
