import { parseHelpMarkdown } from './help-markdown.js';

describe('section audience', () => {
  it('is public unless the id comment says otherwise', () => {
    const [chunk] = parseHelpMarkdown(
      '# Billing\n\n<!-- id: b1, doc: billing/plans -->\n## Plans\n\nText.\n',
    );

    expect(chunk.audience).toBe('public');
  });

  it('reads audience: staff from the id comment', () => {
    const [chunk] = parseHelpMarkdown(
      '# Billing\n\n<!-- id: s1, doc: billing/refund-exceptions, audience: staff -->\n## Exceptions\n\nText.\n',
    );

    expect(chunk).toMatchObject({ id: 's1', doc: 'billing/refund-exceptions', audience: 'staff' });
    expect(chunk.text).toBe('Billing > Exceptions. Text.');
  });

  it('refuses an unknown audience instead of guessing', () => {
    expect(() =>
      parseHelpMarkdown(
        '# Billing\n\n<!-- id: b1, doc: billing/plans, audience: admin -->\n## Plans\n\nText.\n',
      ),
    ).toThrow(/no id comment/);
  });
});
