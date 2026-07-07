// Same route-per-microservice shape as rag-microservice's server.js:
// ingestion-service, retrieval-api, generation-service, colocated here
// for local dev. The only real difference from rag-microservice is what
// /ingest chunks on (function/class boundaries via tree-sitter) instead
// of fixed-size character windows.

import "dotenv/config";
import express from "express";
import { ingestCodebase } from "./ingestion/pipeline.js";
import { retrieve } from "./retrieval/retriever.js";
import { generateAnswer } from "./generation/generator.js";
import { storeSize, clearStore } from "./shared/vectorStore.js";

const REQUIRED_ENV_VARS = ["ANTHROPIC_API_KEY", "VOYAGE_API_KEY"];
const missing = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`Missing required environment variable(s): ${missing.join(", ")}`);
  console.error("Copy .env.example to .env and fill them in before starting the server.");
  process.exit(1);
}

const app = express();
app.use(express.json({ limit: "10mb" }));

// --- ingestion-service ---
// Reads source files from the server's local filesystem (like the CLI) —
// this is a local dev tool, not meant to be exposed publicly.
app.post("/ingest", async (req, res) => {
  try {
    const { rootDir } = req.body;
    if (!rootDir) return res.status(400).json({ error: "Provide a 'rootDir' path to ingest." });
    const results = await ingestCodebase(rootDir);
    res.json({ results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// --- retrieval-api ---
app.get("/retrieve", async (req, res) => {
  try {
    const { query, topK } = req.query;
    if (!query) return res.status(400).json({ error: "Missing 'query' param." });
    const results = await retrieve(query, topK ? Number(topK) : undefined);
    res.json({ results });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// --- generation-service ---
app.post("/ask", async (req, res) => {
  const start = Date.now();
  try {
    const { query, topK } = req.body;
    if (!query) return res.status(400).json({ error: "Missing 'query' in body." });
    const result = await generateAnswer(query, { topK });
    res.json({ ...result, latencyMs: Date.now() - start });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// --- utility / observability ---
app.get("/health", (req, res) => {
  res.json({ status: "ok", chunksInStore: storeSize() });
});

app.delete("/store", (req, res) => {
  clearStore();
  res.json({ status: "cleared" });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Codebase RAG assistant listening on http://localhost:${PORT}`);
});
