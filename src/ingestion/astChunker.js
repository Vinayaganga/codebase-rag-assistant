// AST-aware chunking: parse a source file with tree-sitter and cut it into
// chunks along function/class boundaries instead of arbitrary character
// windows. This is the core difference from rag-microservice's chunker.js.

import { createRequire } from "module";
import Parser from "web-tree-sitter";
import { splitText } from "./textSplitter.js";

const require = createRequire(import.meta.url);

const MAX_CHUNK_SIZE = Number(process.env.MAX_CHUNK_SIZE) || 1500;

let parser;
let jsLanguage;
let tsLanguage;

async function ensureInitialized() {
  if (parser) return;
  await Parser.init();
  parser = new Parser();
  jsLanguage = await Parser.Language.load(
    require.resolve("tree-sitter-wasms/out/tree-sitter-javascript.wasm")
  );
  tsLanguage = await Parser.Language.load(
    require.resolve("tree-sitter-wasms/out/tree-sitter-typescript.wasm")
  );
}

function languageFor(filePath) {
  return filePath.endsWith(".ts") || filePath.endsWith(".tsx") ? tsLanguage : jsLanguage;
}

function isFunctionLikeDeclaration(node) {
  if (node.type !== "lexical_declaration" && node.type !== "variable_declaration") return false;
  return node.namedChildren.some((child) => {
    if (child.type !== "variable_declarator") return false;
    const value = child.childForFieldName("value");
    return value && ["arrow_function", "function_expression", "function"].includes(value.type);
  });
}

function nameForFunctionLikeDeclaration(node) {
  const declarator = node.namedChildren.find((c) => c.type === "variable_declarator");
  const nameNode = declarator && declarator.childForFieldName("name");
  return nameNode ? nameNode.text : "anonymous";
}

function buildChunk(filePath, node, symbolName, symbolType) {
  const startLine = node.startPosition.row + 1;
  const endLine = node.endPosition.row + 1;
  const baseMetadata = { filePath, symbolName, symbolType, startLine, endLine };

  if (node.text.length <= MAX_CHUNK_SIZE) {
    return [{ id: `${filePath}::${symbolName}#${startLine}-${endLine}`, text: node.text, metadata: baseMetadata }];
  }

  // Oversized function/class body — fall back to fixed-size splitting so
  // no single chunk blows past the embedding model's effective context.
  const parts = splitText(node.text, { chunkSize: MAX_CHUNK_SIZE, overlap: 150 });
  return parts.map((text, i) => ({
    id: `${filePath}::${symbolName}#${startLine}-${endLine}-part${i}`,
    text,
    metadata: { ...baseMetadata, part: i, partCount: parts.length },
  }));
}

export async function chunkFile(filePath, text) {
  await ensureInitialized();
  parser.setLanguage(languageFor(filePath));
  const tree = parser.parse(text);
  const root = tree.rootNode;

  const chunks = [];
  const leftover = [];

  for (const node of root.namedChildren) {
    // `export function foo() {}` / `export class Foo {}` / `export default ...`
    // parse as an export_statement wrapping the real declaration — unwrap it
    // so exported symbols (the common case in ESM code) get chunked too.
    const inner = node.type === "export_statement" ? node.childForFieldName("declaration") : node;

    if (!inner) {
      leftover.push(node);
    } else if (inner.type === "function_declaration") {
      const name = inner.childForFieldName("name")?.text || "anonymous";
      chunks.push(...buildChunk(filePath, node, name, "function"));
    } else if (inner.type === "class_declaration") {
      const name = inner.childForFieldName("name")?.text || "anonymous";
      chunks.push(...buildChunk(filePath, node, name, "class"));
    } else if (isFunctionLikeDeclaration(inner)) {
      chunks.push(...buildChunk(filePath, node, nameForFunctionLikeDeclaration(inner), "function"));
    } else {
      leftover.push(node);
    }
  }

  // Imports, top-level statements, etc. that aren't function/class units —
  // grouped into one chunk per file so nothing is silently dropped.
  if (leftover.length > 0) {
    const startLine = leftover[0].startPosition.row + 1;
    const endLine = leftover[leftover.length - 1].endPosition.row + 1;
    chunks.push({
      id: `${filePath}::module-level#${startLine}-${endLine}`,
      text: leftover.map((n) => n.text).join("\n\n"),
      metadata: { filePath, symbolName: "module-level", symbolType: "module", startLine, endLine },
    });
  }

  return chunks;
}
