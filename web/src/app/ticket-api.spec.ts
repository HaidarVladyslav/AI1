import { readNdjson } from './ticket-api';

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      chunks.forEach((chunk) => c.enqueue(enc.encode(chunk)));
      c.close();
    },
  });
}

describe('readNdjson', () => {
  it('parses lines split across chunks', async () => {
    const out: unknown[] = [];
    for await (const item of readNdjson(streamOf('{"a":1}\n{"b"', ':2}\n', '{"c":3}')))
      out.push(item);
    expect(out).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });
});
