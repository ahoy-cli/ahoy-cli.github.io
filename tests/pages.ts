import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";

const distDir = join(import.meta.dirname, "..", "dist");

// Every page in the build, so new pages are tested without editing this list.
export function builtPages(): string[] {
  const pages: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
      } else if (entry.name === "index.html") {
        const route = relative(distDir, dir).split(sep).join("/");
        pages.push(route ? `/${route}/` : "/");
      }
    }
  };
  walk(distDir);
  if (pages.length === 0) {
    throw new Error(`No pages found in ${distDir}. Run "bun run build" first.`);
  }
  return pages.sort();
}
