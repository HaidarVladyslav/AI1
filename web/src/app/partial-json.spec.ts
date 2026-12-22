import { parsePartialJson } from './partial-json';

describe('parsePartialJson', () => {
  it('never throws, for any cut point of a real response', () => {
    const full = JSON.stringify({
      summary: 'Error "503" on login {all users}', // includes the traps
      category: 'bug',
      priority: 'urgent',
      priorityReason: 'All 40 users blocked',
      sentiment: 'negative',
      suggestedActions: ['Check auth service', 'Escalate to on-call'],
    });

    for (let i = 0; i <= full.length; i++) {
      const prefix = full.slice(0, i);
      expect(() => parsePartialJson(prefix)).not.toThrow();
    }

    // Once the whole response has arrived, the result must match a real JSON.parse exactly.
    expect(parsePartialJson(full)).toEqual(JSON.parse(full));
  });

  // Table-driven: one row = one test. Vitest runs the same body once per row and
  // puts the row's `name` into the test title, so a failure tells you exactly which case broke.
  describe('cut off inside a value', () => {
    it.each([
      {
        name: 'half a string',
        input: '{"summary": "Users can',
        expected: { summary: 'Users can' },
      },
      {
        name: 'second field half done',
        input: '{"summary": "Users cannot log in", "category": "bu',
        expected: { summary: 'Users cannot log in', category: 'bu' },
      },
      {
        name: 'half an array item',
        input: '{"suggestedActions": ["Check auth", "Res',
        expected: { suggestedActions: ['Check auth', 'Res'] },
      },
      {
        name: 'array just opened',
        input: '{"suggestedActions": [',
        expected: { suggestedActions: [] },
      },
    ])('$name', ({ input, expected }) => {
      expect(parsePartialJson(input)).toEqual(expected);
    });
  });

  // The cut lands between tokens, not inside a value. Rule: a key only appears once its value
  // has started, so the UI never shows a field with nothing in it.
  describe('cut off in awkward places', () => {
    it.each([
      {
        name: 'inside a key',
        input: '{"summ',
        expected: {},
      },
      {
        name: 'key finished, no colon yet',
        input: '{"summary"',
        expected: {},
      },
      {
        name: 'colon, no value yet',
        input: '{"summary":',
        expected: {},
      },
      {
        name: 'string value just opened',
        input: '{"summary": "',
        expected: { summary: '' }, // the value has started - same rule as "half a string"
      },
      {
        name: 'value complete, no comma yet',
        input: '{"summary": "x"',
        expected: { summary: 'x' },
      },
      {
        name: 'trailing comma',
        input: '{"summary": "x",',
        expected: { summary: 'x' },
      },
      {
        name: 'next key started',
        input: '{"summary": "x", "cat',
        expected: { summary: 'x' },
      },
    ])('$name', ({ input, expected }) => {
      expect(parsePartialJson(input)).toEqual(expected);
    });
  });

  // Characters that look like JSON syntax (or escapes) but sit inside a string value.
  // Backslashes: TypeScript eats one level, so type `\\` to give the parser a single `\`.
  // `input` is raw JSON text (escaped); `expected` is the decoded JS string.
  describe('traps inside strings', () => {
    it.each([
      {
        name: 'escaped newline',
        input: '{"summary": "Line one\\nLine', // parser sees: Line one\nLine (backslash + n)
        expected: { summary: 'Line one\nLine' }, // a real line break
      },
      {
        name: 'escaped quote is not the end of the string',
        input: '{"summary": "Error \\"503\\" on login', // parser sees: Error \"503\" on login
        expected: { summary: 'Error "503" on login' },
      },
      {
        name: 'brackets inside a string are not structure',
        input: '{"summary": "Brackets { and ] inside',
        expected: { summary: 'Brackets { and ] inside' },
      },
      {
        name: 'escaped backslash',
        input: '{"summary": "Path C:\\\\Users', // parser sees: C:\\Users (an escaped backslash)
        expected: { summary: 'Path C:\\Users' }, // decoded: C:\Users (one real backslash)
      },
      {
        name: 'unicode escape',
        input: '{"summary": "Caf\\u00e9 is down', // parser sees: Caf\u00e9
        expected: { summary: 'Café is down' },
      },
      {
        name: 'cut in the middle of an escape',
        input: '{"summary": "Ends with \\', // parser sees a lone backslash at the very end
        expected: { summary: 'Ends with ' }, // drop it until the next chunk says what it is
      },
      // Found by mutation testing: the two rows above can pass even when the parser is wrong.
      {
        name: 'unbalanced bracket inside a string',
        input: '{"summary": "Brackets { inside', // a lone { - it can't cancel out like { and ]
        expected: { summary: 'Brackets { inside' },
      },
      {
        name: 'cut right after an escaped quote',
        input: '{"summary": "Say \\"', // parser sees: Say \" - the " is text, the string is still open
        expected: { summary: 'Say "' },
      },
    ])('$name', ({ input, expected }) => {
      expect(parsePartialJson(input)).toEqual(expected);
    });
  });
});
