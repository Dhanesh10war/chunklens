import { getEncoding, Tiktoken } from 'js-tiktoken';
import { TokenizerEncoding } from '../types';

// Cache encoding instances to avoid repeated initialization overhead
const encodingCache: Partial<Record<TokenizerEncoding, Tiktoken>> = {};

// High-performance bounded token count cache for hot string slices during recursive chunking
const tokenCountCache = new Map<string, number>();
const MAX_TOKEN_CACHE_SIZE = 10000;

export function getTokenizer(encoding: TokenizerEncoding = 'o200k_base'): Tiktoken {
  if (!encodingCache[encoding]) {
    try {
      encodingCache[encoding] = getEncoding(encoding);
    } catch {
      // Fallback to cl100k_base if o200k_base fails
      try {
        encodingCache[encoding] = getEncoding('cl100k_base');
      } catch (err) {
        console.error('Failed to initialize tokenizer encoding:', err);
        throw err;
      }
    }
  }
  return encodingCache[encoding]!;
}

/**
 * Pre-warms the tokenizer instance in idle or background worker time
 */
export function warmupTokenizer(encoding: TokenizerEncoding = 'o200k_base'): void {
  try {
    getTokenizer(encoding);
  } catch (err) {
    console.warn('Tokenizer pre-warm failed:', err);
  }
}

/**
 * Counts exact BPE tokens for given text with sub-millisecond memoized lookup
 */
export function countTokens(text: string, encoding: TokenizerEncoding = 'o200k_base'): number {
  if (!text) return 0;

  // Cache lookups for spans up to 4096 characters to accelerate recursive chunking
  const shouldCache = text.length <= 4096;
  const cacheKey = shouldCache ? `${encoding}:${text}` : null;

  if (cacheKey) {
    const cached = tokenCountCache.get(cacheKey);
    if (cached !== undefined) return cached;
  }

  try {
    const enc = getTokenizer(encoding);
    const count = enc.encode(text).length;

    if (cacheKey) {
      if (tokenCountCache.size >= MAX_TOKEN_CACHE_SIZE) {
        // Evict oldest 1,000 entries
        const iterator = tokenCountCache.keys();
        for (let i = 0; i < 1000; i++) {
          const key = iterator.next().value;
          if (key) tokenCountCache.delete(key);
          else break;
        }
      }
      tokenCountCache.set(cacheKey, count);
    }

    return count;
  } catch (e) {
    // Fallback heuristic: roughly ~4 chars per token if tokenizer encounters unhandled edge
    console.warn('Tokenizer fallback count used:', e);
    return Math.ceil(text.length / 4);
  }
}

/**
 * Slices text up to maxTokens using the BPE tokenizer
 */
export function truncateByTokens(text: string, maxTokens: number, encoding: TokenizerEncoding = 'o200k_base'): string {
  if (!text || maxTokens <= 0) return '';
  try {
    const enc = getTokenizer(encoding);
    const tokens = enc.encode(text);
    if (tokens.length <= maxTokens) return text;
    const truncatedTokens = tokens.slice(0, maxTokens);
    return enc.decode(truncatedTokens);
  } catch {
    return text.slice(0, maxTokens * 4);
  }
}
