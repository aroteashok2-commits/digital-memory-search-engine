/**
 * DIGITAL MEMORY SEARCH ENGINE — TEXT & MARKDOWN PARSER
 * Splits documents into contextual 512-token chunks with 64-token sliding margins.
 */

function chunkText(text, maxTokens = 512, overlapTokens = 64) {
  if (!text || typeof text !== 'string') return [];

  // Approximate tokens by splitting on whitespace
  const words = text.trim().split(/\s+/);
  if (words.length <= maxTokens) {
    return [{
      content: text.trim(),
      tokenCount: words.length,
      chunkIndex: 0
    }];
  }

  const chunks = [];
  let start = 0;
  let chunkIndex = 0;

  while (start < words.length) {
    const end = Math.min(words.length, start + maxTokens);
    const slice = words.slice(start, end).join(' ');
    chunks.push({
      content: slice,
      tokenCount: end - start,
      chunkIndex
    });
    chunkIndex++;
    if (end >= words.length) break;
    start += (maxTokens - overlapTokens);
  }

  return chunks;
}

function parseTextFile(content, filename) {
  const chunks = chunkText(content);
  return {
    filename,
    type: filename.endsWith('.md') ? 'note' : 'text',
    extractedText: content,
    chunks: chunks.map(c => ({
      ...c,
      metadata: { source: filename, parser: 'PlainText/Markdown' }
    }))
  };
}

module.exports = {
  chunkText,
  parseTextFile
};

