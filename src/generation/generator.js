import Anthropic from "@anthropic-ai/sdk";
import { retrieve } from "../retrieval/retriever.js";

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

function buildPrompt(query, chunks) {
  const context = chunks
    .map((c, i) => {
      const { filePath, startLine, endLine, symbolType, symbolName } = c.metadata;
      return `[${i + 1}] (${filePath}:${startLine}-${endLine}, ${symbolType} ${symbolName})\n${c.text}`;
    })
    .join("\n\n---\n\n");

  return `You are answering a question about a codebase using only the context provided below.
If the context doesn't contain the answer, say so clearly instead of guessing.
Cite sources using their [number] when you use them.

CONTEXT:
${context}

QUESTION:
${query}`;
}

export async function generateAnswer(query, { topK } = {}) {
  const chunks = await retrieve(query, topK);

  if (chunks.length === 0) {
    return {
      answer: "No code has been ingested yet, so there's nothing to search.",
      sources: [],
    };
  }

  const prompt = buildPrompt(query, chunks);

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1000,
    messages: [{ role: "user", content: prompt }],
  });

  const answer = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");

  return {
    answer,
    sources: chunks.map((c) => ({
      filePath: c.metadata.filePath,
      lines: `${c.metadata.startLine}-${c.metadata.endLine}`,
      symbolType: c.metadata.symbolType,
      symbolName: c.metadata.symbolName,
      score: c.score,
    })),
  };
}
