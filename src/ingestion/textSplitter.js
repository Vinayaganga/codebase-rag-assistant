// Fixed-size splitting with overlap, ported from rag-microservice's
// chunker.js. Used as a fallback when an AST-extracted chunk (a whole
// function/class) is too large to embed as one unit.

export function splitText(text, { chunkSize = 1500, overlap = 150 } = {}) {
  const parts = [];
  let start = 0;

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    const part = text.slice(start, end).trim();
    if (part.length > 0) parts.push(part);
    if (end === text.length) break;
    start = end - overlap;
  }

  return parts;
}
