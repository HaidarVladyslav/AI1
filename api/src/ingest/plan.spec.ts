import { hashChunk, planSync } from './plan.js';

const chunk = (id: string, text = `text of ${id}`) => ({
  id,
  doc: `area/${id}`,
  audience: 'public' as const,
  text,
});

describe('planSync', () => {
  it('embeds everything when nothing is stored yet', () => {
    const plan = planSync([], [chunk('a1'), chunk('a2')]);

    expect(plan.toEmbed.map((c) => c.id)).toEqual(['a1', 'a2']);
    expect(plan.unchanged).toBe(0);
    expect(plan.toDelete).toEqual([]);
  });

  it('skips chunks whose stored hash matches', () => {
    const a1 = chunk('a1');
    const plan = planSync([{ id: 'a1', contentHash: hashChunk(a1) }], [a1]);

    expect(plan.toEmbed).toEqual([]);
    expect(plan.unchanged).toBe(1);
  });

  it('re-embeds a chunk whose text changed, and only that chunk', () => {
    const stored = [
      { id: 'a1', contentHash: hashChunk(chunk('a1')) },
      { id: 'a2', contentHash: hashChunk(chunk('a2')) },
    ];
    const plan = planSync(stored, [chunk('a1', 'new text'), chunk('a2')]);

    expect(plan.toEmbed.map((c) => c.id)).toEqual(['a1']);
    expect(plan.toEmbed[0].contentHash).toBe(hashChunk(chunk('a1', 'new text')));
    expect(plan.unchanged).toBe(1);
  });

  it('deletes stored chunks that are no longer in the document', () => {
    const stored = [
      { id: 'a1', contentHash: hashChunk(chunk('a1')) },
      { id: 'gone', contentHash: 'x' },
    ];
    const plan = planSync(stored, [chunk('a1')]);

    expect(plan.toDelete).toEqual(['gone']);
  });

  it('treats a changed doc as a change, even when the text is the same', () => {
    const before = hashChunk({
      id: 'a1',
      doc: 'area/old',
      audience: 'public' as const,
      text: 'same',
    });
    const plan = planSync(
      [{ id: 'a1', contentHash: before }],
      [{ id: 'a1', doc: 'area/new', audience: 'public' as const, text: 'same' }],
    );

    expect(plan.toEmbed.map((c) => c.id)).toEqual(['a1']);
  });
});
