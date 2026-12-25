/** Who may see a section. Public sections are for everyone; staff sections only for staff. */
export type Audience = 'public' | 'staff';

export interface HelpChunk {
  id: string;
  doc: string;
  audience: Audience;
  text: string;
}

/**
 * Parses one help document (Markdown) into chunks: one chunk per `##` section.
 *
 *   # Billing                                  <- the area (H1), first line
 *   <!-- id: b1, doc: billing/plans -->        <- stable id and doc slug, before each section
 *   ## Plans                                   <- section title (H2)
 *   Plans: Free, Team at $12 per user ...      <- section body, up to the next H2
 *
 * A chunk's text is "<area> > <section>. <body>", so the heading path is in the text that gets
 * embedded and matched by BM25. Ids must be unique across all documents: the eval labels use them.
 */
export function parseHelpMarkdown(source: string): HelpChunk[] {
  // A UTF-8 byte-order mark (written by some Windows editors) would hide the H1 from the match below.
  const lines = source.replace(/^\uFEFF/, '').split('\n');
  const h1 = lines
    .find((line) => line.startsWith('# '))
    ?.slice(2)
    .trim();
  if (!h1) throw new Error('help document has no "# Area" heading');

  const chunks: HelpChunk[] = [];
  let meta: HelpChunk | null = null;
  let section: { title: string; chunk: HelpChunk; body: string[] } | null = null;

  const finish = () => {
    if (!section) return;
    chunks.push({
      ...section.chunk,
      text: `${h1} > ${section.title}. ${section.body.join('\n').trim()}`,
    });
    section = null;
  };

  for (const line of lines) {
    const comment =
      /^<!--\s*id:\s*(\S+?),\s*doc:\s*(\S+?)(?:,\s*audience:\s*(public|staff))?\s*-->$/.exec(
        line.trim(),
      );
    if (comment) {
      meta = {
        id: comment[1],
        doc: comment[2],
        audience: (comment[3] as Audience) ?? 'public',
        text: '',
      };
    } else if (line.startsWith('## ')) {
      finish();
      if (!meta) throw new Error(`section "${line.slice(3).trim()}" has no id comment above it`);
      section = { title: line.slice(3).trim(), chunk: meta, body: [] };
      meta = null;
    } else if (section) {
      section.body.push(line);
    }
  }
  finish();
  return chunks;
}
