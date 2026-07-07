// Recursively finds source files under a root directory, skipping the
// usual noise (dependencies, VCS metadata, build output, the vector store).

import fs from "fs";
import path from "path";

const IGNORED_DIRS = new Set(["node_modules", ".git", "dist", "data", "build", "coverage"]);
const ALLOWED_EXTENSIONS = new Set([".js", ".jsx", ".ts", ".tsx"]);

export function walkSourceFiles(rootDir) {
  const results = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (ALLOWED_EXTENSIONS.has(path.extname(entry.name))) {
        results.push(fullPath);
      }
    }
  }

  walk(rootDir);
  return results;
}
