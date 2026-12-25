import { parseHelpMarkdown } from './help-markdown.js';
import { loadHelpDocuments } from './help-source.js';

describe('parseHelpMarkdown', () => {
  it('builds the chunk text as "<area> > <section>. <body>"', () => {
    const chunks = parseHelpMarkdown(
      [
        '# Billing',
        '',
        '<!-- id: b9, doc: billing/example -->',
        '## Changing plans',
        '',
        'Upgrades take effect now.',
        '',
      ].join('\n'),
    );

    expect(chunks).toEqual([
      {
        id: 'b9',
        doc: 'billing/example',
        audience: 'public',
        text: 'Billing > Changing plans. Upgrades take effect now.',
      },
    ]);
  });

  it('ignores a UTF-8 byte-order mark at the start of the file', () => {
    const chunks = parseHelpMarkdown(
      '\uFEFF# Billing\n\n<!-- id: b1, doc: billing/plans -->\n## Plans\n\nText.\n',
    );
    expect(chunks.map((c) => c.id)).toEqual(['b1']);
  });

  it('refuses a section that has no id comment', () => {
    expect(() => parseHelpMarkdown('# Billing\n\n## Plans\n\nText.\n')).toThrow(/no id comment/);
  });

  it('refuses a document without an area heading', () => {
    expect(() => parseHelpMarkdown('## Plans\n')).toThrow(/Area/);
  });
});

describe('help documents', () => {
  it('has the 38 sections (37 for the eval labels, plus the staff section)', () => {
    const ids = loadHelpDocuments()
      .flatMap((d) => d.chunks.map((c) => c.id))
      .sort();

    expect(ids).toHaveLength(38);
    expect(ids).toEqual(expect.arrayContaining(['b1', 'p8', 'x3', 'st1']));
  });

  it('have unique ids across all files', () => {
    const ids = loadHelpDocuments().flatMap((d) => d.chunks.map((c) => c.id));

    expect(new Set(ids).size).toBe(ids.length);
  });
});
