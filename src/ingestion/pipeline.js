import fs from "fs";
import path from "path";
import { walkSourceFiles } from "./walker.js";
import { chunkFile } from "./astChunker.js";
import { embedTexts } from "../embedding/embeddingClient.js";
import { upsertChunks } from "../shared/vectorStore.js";

export async function ingestCodebase(rootDir) {
  const files = walkSourceFiles(rootDir);
  const results = [];

  for (const filePath of files) {
    const text = fs.readFileSync(filePath, "utf-8");
    const relPath = path.relative(rootDir, filePath);
    const rawChunks = await chunkFile(relPath, text);
    if (rawChunks.length === 0) continue;

    const ingestedAt = new Date().toISOString();
    const chunks = rawChunks.map((c) => ({
      ...c,
      metadata: { ...c.metadata, ingestedAt },
    }));

    const embeddings = await embedTexts(chunks.map((c) => c.text), "document");
    const records = chunks.map((chunk, i) => ({ ...chunk, embedding: embeddings[i] }));

    const count = upsertChunks(records);
    results.push({ file: relPath, chunksIngested: count });
  }

  return results;
}
