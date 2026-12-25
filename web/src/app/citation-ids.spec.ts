import { splitAnswer } from './answer-api';

describe('splitAnswer with multi-letter ids', () => {
  it('turns an st1 marker into a citation', () => {
    expect(splitAnswer('Northwind Labs [st1].', ['st1'])).toEqual([
      { kind: 'text', text: 'Northwind Labs ' },
      { kind: 'cite', id: 'st1' },
      { kind: 'text', text: '.' },
    ]);
  });
});
