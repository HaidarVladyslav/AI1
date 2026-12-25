/**
 * Retrieval eval: for each question, rank the chunks and measure where the chunks that should
 * come back actually land.
 *   recall@k: share of a question's relevant chunks found in the top k (averaged over questions)
 *   MRR:      mean of 1 / rank of the first relevant chunk (0 if none is returned)
 *
 * The retriever is a plug-in: anything that maps (query, chunks) to ranked chunk ids can be
 * scored the same way. The baseline here is BM25 over the same text (no embeddings yet).
 *
 * Run: npm run eval:retrieval
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadHelpDocuments } from '../../src/ingest/help-source.js';
import { EMBEDDING_MODEL, embedPassages, embedQuery } from '../../src/rag/embeddings.js';

interface Chunk {
  id: string;
  doc: string;
  text: string;
}
interface Question {
  id: string;
  question: string;
  relevant: string[];
}
type Retriever = (query: string, chunks: Chunk[]) => string[] | Promise<string[]>;

const KS = [1, 3, 5] as const;
const dir = import.meta.dirname;

const chunks: Chunk[] = loadHelpDocuments().flatMap((d) => d.chunks);
const questions = readJsonl<Question>(join(dir, 'questions.jsonl'));

// Fail fast if a label points at a chunk that doesn't exist: the score would be meaningless.
const chunkIds = new Set(chunks.map((c) => c.id));
for (const q of questions) {
  for (const id of q.relevant) {
    if (!chunkIds.has(id)) throw new Error(`${q.id} points at unknown chunk ${id}`);
  }
}

const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'can',
  'do',
  'for',
  'from',
  'how',
  'i',
  'if',
  'in',
  'is',
  'it',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'the',
  'to',
  'we',
  'what',
  'when',
  'where',
  'which',
  'who',
  'with',
  'you',
  'your',
  'there',
  'this',
  'that',
  'does',
  'did',
  'get',
  'after',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !STOPWORDS.has(t));
}

/**
 * BM25 (k1 = 1.5, b = 0.75) over the chunk text. Ties break by chunk id, so the result does not
 * depend on how the files are laid out on disk.
 */
const bm25 = (query: string, docs: Chunk[]): string[] => {
  const k1 = 1.5;
  const b = 0.75;
  const tokenized = docs.map((d) => tokenize(d.text));
  const avgLen = tokenized.reduce((s, t) => s + t.length, 0) / tokenized.length;
  const df = new Map<string, number>();
  for (const toks of tokenized) {
    for (const t of new Set(toks)) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const n = docs.length;
  const queryTerms = [...new Set(tokenize(query))];

  const scored = docs.map((d, i) => {
    const toks = tokenized[i];
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const term of queryTerms) {
      const f = tf.get(term) ?? 0;
      if (f === 0) continue;
      const idf = Math.log(1 + (n - (df.get(term) ?? 0) + 0.5) / ((df.get(term) ?? 0) + 0.5));
      score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * toks.length) / avgLen));
    }
    return { id: d.id, score };
  });
  return scored.sort((x, y) => y.score - x.score || x.id.localeCompare(y.id)).map((s) => s.id);
};

interface Result {
  question: Question;
  ranked: string[];
}

/**
 * Naive RAG: embed every chunk once, embed the question, rank by cosine similarity.
 * Vectors come out normalised, so the dot product is the cosine.
 */
async function naiveRagRetriever(): Promise<(query: string, docs: Chunk[]) => Promise<string[]>> {
  const passageVectors = new Map<string, number[]>();
  const vectors = await embedPassages(chunks.map((c) => c.text));
  chunks.forEach((c, i) => passageVectors.set(c.id, vectors[i]));

  return async (query, docs) => {
    const q = await embedQuery(query);
    return docs
      .map((d) => ({ id: d.id, score: dot(q, passageVectors.get(d.id)!) }))
      .sort((x, y) => y.score - x.score || x.id.localeCompare(y.id))
      .map((s) => s.id);
  };
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/**
 * Hybrid: run BM25 and naive RAG, then merge the two rankings with Reciprocal Rank Fusion.
 * Each list adds 1 / (RRF_K + rank) per chunk, so only ranks matter, not the scores (which
 * aren't on the same scale). k = 60 is the usual default from the original RRF paper.
 */
const RRF_K = 60;

async function hybridRetriever(): Promise<Retriever> {
  const dense = await naiveRagRetriever();
  return async (query, docs) => {
    const fused = new Map<string, number>();
    for (const ranked of [bm25(query, docs), await dense(query, docs)]) {
      ranked.forEach((id, rank) => fused.set(id, (fused.get(id) ?? 0) + 1 / (RRF_K + rank + 1)));
    }
    // Ties break by chunk id, the same rule as the single retrievers.
    return [...fused.entries()]
      .sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
      .map(([id]) => id);
  };
}

async function evaluate(retriever: Retriever) {
  const results: Result[] = [];
  for (const question of questions) {
    results.push({ question, ranked: await retriever(question.question, chunks) });
  }

  const recallAt = (k: number) =>
    mean(
      results.map(({ question, ranked }) => {
        const top = new Set(ranked.slice(0, k));
        return question.relevant.filter((id) => top.has(id)).length / question.relevant.length;
      }),
    );
  const mrr = mean(
    results.map(({ question, ranked }) => {
      const rank = ranked.findIndex((id) => question.relevant.includes(id));
      return rank === -1 ? 0 : 1 / (rank + 1);
    }),
  );
  return { results, recallAt, mrr };
}

function mean(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

function readJsonl<T>(file: string): T[] {
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as T);
}

const retrievers: [string, Retriever][] = [
  ['BM25', bm25],
  [`naive RAG (${EMBEDDING_MODEL}, cosine)`, await naiveRagRetriever()],
  [`hybrid (BM25 + naive RAG, RRF k=${RRF_K})`, await hybridRetriever()],
];

for (const [name, retriever] of retrievers) {
  const { results, recallAt, mrr } = await evaluate(retriever);

  console.log(
    `Corpus: ${chunks.length} chunks. Questions: ${questions.length}. Retriever: ${name}.\n`,
  );
  for (const k of KS) console.log(`recall@${k}: ${recallAt(k).toFixed(3)}`);
  console.log(`MRR:      ${mrr.toFixed(3)}\n`);

  console.log('Questions where a relevant chunk is not in the top 3:');
  for (const { question, ranked } of results) {
    const found = question.relevant.map((id) => ranked.indexOf(id) + 1).filter((r) => r > 0);
    const best = found.length ? Math.min(...found) : 0;
    if (best === 0 || best > 3) {
      const top3 = ranked.slice(0, 3).join(', ');
      console.log(
        `  ${question.id} "${question.question}" wanted [${question.relevant.join(', ')}] got top3 [${top3}]` +
          (best === 0 ? ' (never returned)' : ` (first hit at rank ${best})`),
      );
    }
  }
  console.log('');
}
