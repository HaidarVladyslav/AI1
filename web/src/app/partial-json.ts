export function repairJson(text: string): string {
  let inString = false; // are we inside "..." right now?
  let escaped = false; // was the previous character a backslash?
  const stack: string[] = []; // open { and [ that aren't closed yet

  let stringStart = -1; // position of the " that opened the current string
  let stringIsKey = false; // is the current string a key (true) or a value (false)?
  let lastToken = ''; // the last { [ , : seen OUTSIDE a string

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false; // this character was escaped: skip it
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      // any other character inside a string is just text: do nothing
    } else {
      if (ch === '"') {
        inString = true;
        stringStart = i;
        stringIsKey = stack.at(-1) === '{' && lastToken !== ':';
      } else if (ch === '{' || ch === '[') {
        stack.push(ch);
        lastToken = ch;
      } else if (ch === '}' || ch === ']') {
        stack.pop();
        lastToken = ch;
      } else if (ch === ',' || ch === ':') {
        lastToken = ch;
      }
    }
  }

  let result = text;

  if (escaped) {
    result = result.slice(0, -1);
  }

  if (inString && stringIsKey) {
    result = result.slice(0, stringStart);
    inString = false;
  }

  if (inString) {
    result += '"';
  }

  if (!inString) {
    result = result.trimEnd();

    if (result.endsWith(',')) {
      result = result.slice(0, -1);
    }
  }

  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i] === '{') {
      result += '}';
    } else {
      result += ']';
    }
  }

  return result;
} // returns the fixed-up text

export function parsePartialJson(text: string): Record<string, unknown> {
  try {
    return JSON.parse(repairJson(text));
  } catch {
    return {};
  }
}
