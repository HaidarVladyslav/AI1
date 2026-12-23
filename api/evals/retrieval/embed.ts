/**
 * Local embeddings for the RAG retriever. Runs on this machine with no API key: the model is
 * downloaded once by @huggingface/transformers and cached.
 *
 * bge-small-en-v1.5 (384 dims). Its docs ask for a fixed instruction on queries (not on passages),
 * so queries get that prefix and chunks don't.
 */
import { pipeline, type FeatureExtractionPipeline } from '@huggingface/transformers';

export const EMBEDDING_MODEL = 'Xenova/bge-small-en-v1.5';
const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';

let extractorPromise: Promise<FeatureExtractionPipeline> | undefined;

function extractor(): Promise<FeatureExtractionPipeline> {
  extractorPromise ??= pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: 'q8' });
  return extractorPromise;
}

async function embed(texts: string[]): Promise<number[][]> {
  const model = await extractor();
  // Pooling and normalising are both part of this model's recipe: cosine similarity is then a dot product.
  const output = await model(texts, { pooling: 'cls', normalize: true });
  return output.tolist() as number[][];
}

export function embedPassages(texts: string[]): Promise<number[][]> {
  return embed(texts);
}

export async function embedQuery(text: string): Promise<number[]> {
  const [vector] = await embed([QUERY_PREFIX + text]);
  return vector;
}
