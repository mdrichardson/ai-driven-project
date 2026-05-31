/**
 * HuggingFace embedding wrapper — nomic-embed-text-v1.5, 256d Matryoshka.
 * Lazy-loads from CLAUDE_PLUGIN_DATA/node_modules.
 */

const { NODE_MODULES, HF_CACHE, MODEL_NAME, EMBEDDING_DIM } = require('./config');

let extractor = null;
let transformersModule = null;

/**
 * Load the transformers module from plugin data node_modules.
 */
function getTransformers() {
  if (transformersModule) return transformersModule;
  const modulePath = require.resolve('@huggingface/transformers', { paths: [NODE_MODULES] });
  transformersModule = require(modulePath);
  return transformersModule;
}

/**
 * Initialize the embedding pipeline (lazy, cached after first call).
 */
async function getExtractor() {
  if (extractor) return extractor;

  const { pipeline, env } = getTransformers();

  // Configure cache directory
  env.cacheDir = HF_CACHE;
  // Use WASM backend for maximum compatibility (no native deps)
  env.backends.onnx.wasm.proxy = false;

  extractor = await pipeline('feature-extraction', MODEL_NAME, {
    quantized: true,
    revision: 'main',
  });

  return extractor;
}

/**
 * Embed text with nomic prefix.
 * Applies layer_norm before Matryoshka truncation per nomic-embed-text-v1.5 spec.
 * @param {string} text - Text to embed
 * @param {'search_query'|'search_document'} prefix - Nomic task prefix
 * @returns {Promise<number[]>} - 256-dimensional embedding vector
 */
async function embed(text, prefix = 'search_document') {
  const ext = await getExtractor();
  const { layer_norm } = getTransformers();

  const prefixed = `${prefix}: ${text}`;
  const output = await ext(prefixed, { pooling: 'mean', normalize: false });

  // Apply layer_norm → truncate to Matryoshka dim → L2 normalize
  const normed = layer_norm(output, [output.dims.at(-1)]);
  const truncated = normed.slice(null, [0, EMBEDDING_DIM]);
  const normalized = truncated.normalize(2, -1);

  return Array.from(normalized.data);
}

/**
 * Warm up the model — trigger download if not cached.
 * Call this during SessionStart (120s timeout) to avoid cold-start on PreToolUse (30s).
 */
async function warmup() {
  await getExtractor();
}

module.exports = { embed, warmup };
