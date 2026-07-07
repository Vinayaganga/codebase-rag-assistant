# Codebase RAG Assistant

A RAG assistant over source code. The key difference from its sibling
project, `rag-microservice`, is **how it chunks**: instead of fixed-size
character windows, it parses each file with tree-sitter and cuts chunks
along function/class boundaries, so retrieval returns whole, coherent code
units instead of arbitrary slices of text.

Currently supports JavaScript/TypeScript (`.js`, `.jsx`, `.ts`, `.tsx`).

## Setup

```bash
cp .env.example .env
# fill in ANTHROPIC_API_KEY and VOYAGE_API_KEY
npm install
```

## Run

```bash
npm start
# server on http://localhost:3001 (rag-microservice uses 3000, so both can run at once)
```

## Ingest a codebase

Option A — CLI:
```bash
node src/ingestion/cli.js ../rag-microservice/src
```
(Ingesting `rag-microservice`'s own source is a good smoke test — it's a
small, real JS codebase sitting right next to this project.)

Option B — HTTP (reads from the server's local filesystem, so this is a
local dev tool, not meant to be exposed publicly):
```bash
curl -X POST http://localhost:3001/ingest \
  -H "Content-Type: application/json" \
  -d '{ "rootDir": "../rag-microservice/src" }'
```

## Query

Retrieval only:
```bash
curl "http://localhost:3001/retrieve?query=how+does+the+vector+store+dedupe+records&topK=3"
```

Full RAG (retrieve + generate a grounded answer citing file:line):
```bash
curl -X POST http://localhost:3001/ask \
  -H "Content-Type: application/json" \
  -d '{ "query": "How does the vector store handle deduplication?" }'
```

## Health / reset

```bash
curl http://localhost:3001/health
curl -X DELETE http://localhost:3001/store
```

## Rate limits

Voyage AI free-tier accounts (no payment method on file) are capped at 3
requests/minute, and ingestion fires one embedding request per file —
`embeddingClient.js` retries on 429s with backoff, so ingesting a multi-file
codebase will self-pace and just take longer rather than fail outright.

## Related projects

- [`rag-microservice`](../rag-microservice) — the sibling project this one
  forked its `vectorStore.js` and `embeddingClient.js` from. Chunks documents
  by fixed-size character windows instead of AST boundaries, and has an eval
  harness (`npm run eval`) worth adapting here once this project needs one.

## Architecture

```
src/
  ingestion/
    astChunker.js   parses a file with tree-sitter, extracts one chunk per
                    function/class (JS via tree-sitter-javascript.wasm,
                    TS via tree-sitter-typescript.wasm — both loaded via
                    web-tree-sitter, no native compilation required).
                    Falls back to fixed-size splitting (textSplitter.js) for
                    any chunk over MAX_CHUNK_SIZE (default 1500 chars).
    textSplitter.js fixed-size splitting with overlap, used only as the
                    oversized-chunk fallback above
    walker.js       recursively finds source files, skips node_modules/.git/etc.
    pipeline.js     walk -> parse -> chunk -> embed -> store
    cli.js          node src/ingestion/cli.js <rootDir>
  retrieval/        query embedding + vector search (same pattern as rag-microservice)
  generation/       prompt construction (cites file:line) + Claude call
  embedding/        Voyage AI client — copied verbatim from rag-microservice
  shared/           vector store — copied verbatim from rag-microservice
```

## Next steps / upgrade paths

- **More languages**: `tree-sitter-wasms` bundles prebuilt grammars for many
  languages (Python, Go, Rust, etc.) — add a grammar load + a
  language-specific symbol-extraction branch in `astChunker.js`.
- **Method-level chunking**: classes are currently ingested as a single
  chunk. For large classes, chunk per-method instead, with the class
  signature as shared context.
- **Incremental re-indexing**: hash each chunk's text and skip re-embedding
  unchanged functions on repeat ingestion runs, instead of re-embedding the
  whole codebase every time.
