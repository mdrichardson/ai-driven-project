/**
 * Markdown section chunker — splits by ## headings, merges small paragraphs.
 * Target ~500 tokens per chunk (rough estimate: 1 token ≈ 4 chars).
 */

const MAX_CHUNK_CHARS = 2000; // ~500 tokens

/**
 * Chunk a markdown file into sections.
 * @param {string} content - Markdown file content
 * @returns {{ heading: string, text: string, startLine: number, endLine: number }[]}
 */
function chunkMarkdown(content) {
  const lines = content.split('\n');

  // Find ## heading boundaries
  const headingIndices = [];
  for (let i = 0; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) {
      headingIndices.push(i);
    }
  }

  if (headingIndices.length === 0) {
    // No headings — chunk by paragraphs
    return chunkByParagraphs(lines);
  }

  const chunks = [];

  // Content before first heading (if any)
  if (headingIndices[0] > 0) {
    const text = lines.slice(0, headingIndices[0]).join('\n').trim();
    if (text) {
      chunks.push({ heading: '(preamble)', text, startLine: 1, endLine: headingIndices[0] });
    }
  }

  // Each heading section
  for (let i = 0; i < headingIndices.length; i++) {
    const start = headingIndices[i];
    const end = i + 1 < headingIndices.length ? headingIndices[i + 1] : lines.length;
    const heading = lines[start].replace(/^##\s+/, '').trim();
    const text = lines.slice(start, end).join('\n').trim();

    if (text.length > MAX_CHUNK_CHARS) {
      // Split oversized sections into sub-chunks
      const subChunks = splitLargeChunk(text, heading, start + 1);
      chunks.push(...subChunks);
    } else if (text) {
      chunks.push({ heading, text, startLine: start + 1, endLine: end });
    }
  }

  return chunks;
}

/**
 * Chunk content without headings by double-newline paragraphs, merging small ones.
 * Tracks actual line positions by scanning the original lines array.
 */
function chunkByParagraphs(lines) {
  // Build paragraph list with actual line positions
  const paragraphs = [];
  let paraStart = -1;
  let paraLines = [];

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === '') {
      if (paraLines.length > 0) {
        paragraphs.push({ text: paraLines.join('\n'), startLine: paraStart + 1, endLine: i });
        paraLines = [];
        paraStart = -1;
      }
    } else {
      if (paraStart === -1) paraStart = i;
      paraLines.push(lines[i]);
    }
  }
  if (paraLines.length > 0) {
    paragraphs.push({ text: paraLines.join('\n'), startLine: paraStart + 1, endLine: lines.length });
  }

  // Merge small paragraphs into chunks up to MAX_CHUNK_CHARS
  const chunks = [];
  let current = '';
  let chunkStart = 0;
  let chunkEnd = 0;

  for (const para of paragraphs) {
    if (current && (current.length + para.text.length) > MAX_CHUNK_CHARS) {
      chunks.push({ heading: '(paragraph)', text: current.trim(), startLine: chunkStart, endLine: chunkEnd });
      current = '';
      chunkStart = 0;
    }
    if (!current) chunkStart = para.startLine;
    current += (current ? '\n\n' : '') + para.text;
    chunkEnd = para.endLine;
  }

  if (current.trim()) {
    chunks.push({ heading: '(paragraph)', text: current.trim(), startLine: chunkStart, endLine: chunkEnd });
  }

  return chunks;
}

/**
 * Split an oversized heading section into smaller chunks.
 */
function splitLargeChunk(text, heading, startLine) {
  const lines = text.split('\n');
  const chunks = [];
  let current = '';
  let chunkStart = startLine;
  let lineOffset = 0;
  let partNum = 1;

  for (const line of lines) {
    if (current && (current.length + line.length + 1) > MAX_CHUNK_CHARS) {
      chunks.push({
        heading: `${heading} (part ${partNum})`,
        text: current.trim(),
        startLine: chunkStart,
        endLine: chunkStart + lineOffset - 1,
      });
      partNum++;
      chunkStart += lineOffset;
      current = '';
      lineOffset = 0;
    }
    current += (current ? '\n' : '') + line;
    lineOffset++;
  }

  if (current.trim()) {
    chunks.push({
      heading: partNum > 1 ? `${heading} (part ${partNum})` : heading,
      text: current.trim(),
      startLine: chunkStart,
      endLine: chunkStart + lineOffset - 1,
    });
  }

  return chunks;
}

module.exports = { chunkMarkdown };
