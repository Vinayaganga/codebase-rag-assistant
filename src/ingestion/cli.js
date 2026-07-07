// Usage: node src/ingestion/cli.js <rootDir>
// Recursively ingests every .js/.jsx/.ts/.tsx file under rootDir.

import "dotenv/config";
import { ingestCodebase } from "./pipeline.js";

const rootDir = process.argv[2];

if (!rootDir) {
  console.error("Usage: node src/ingestion/cli.js <rootDir>");
  process.exit(1);
}

console.log(`Ingesting codebase at ${rootDir}...`);
const results = await ingestCodebase(rootDir);
results.forEach((r) => console.log(`  ${r.file}: ${r.chunksIngested} chunks`));
console.log(`Done. ${results.length} file(s) ingested.`);
