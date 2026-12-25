import { extractCitations } from './answers.service.js';

describe('citation ids', () => {
  it('accepts section ids with more than one letter, like st1', () => {
    expect(extractCitations('Northwind Labs is on Business [st1].', ['st1', 'b2'])).toEqual([
      'st1',
    ]);
  });
});
