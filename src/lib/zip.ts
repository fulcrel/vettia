import { unzipSync } from "fflate";
import type { SubmissionFileEntry } from "./types";

const MAX_EXTRACTED_BYTES = 100 * 1024 * 1024;
const MAX_FILE_COUNT = 2000;
const MAX_PREVIEW_BYTES = 512 * 1024;

const IGNORED_SEGMENTS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "target",
  ".venv",
  "venv",
  "__pycache__",
  ".idea",
  ".vscode",
  ".DS_Store",
  "coverage",
  "out",
]);

const TEXT_EXTENSIONS = new Set([
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "md", "markdown", "txt",
  "py", "go", "rs", "java", "kt", "c", "cc", "cpp", "h", "hpp", "cs", "rb",
  "php", "swift", "sh", "bash", "zsh", "sql", "yaml", "yml", "toml", "ini",
  "xml", "html", "css", "scss", "less", "env", "dockerfile", "makefile",
  "csv", "log", "gitignore", "editorconfig", "prisma", "graphql", "vue", "svelte",
]);

export function shouldIgnoreZipPath(rawPath: string): boolean {
  const clean = rawPath.replace(/\\/g, "/");
  const segments = clean.split("/").filter(Boolean);
  return segments.some((seg) => IGNORED_SEGMENTS.has(seg));
}

export function sanitizeArchiveEntryPath(rawPath: string): string | null {
  if (!rawPath || rawPath.includes("\0")) return null;
  const normalized = rawPath.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[a-zA-Z]:/.test(normalized)) {
    return null;
  }
  const segments = normalized.split("/").filter((s) => s.length > 0 && s !== ".");
  if (segments.length === 0) return null;
  if (segments.some((seg) => seg === "..")) {
    return null;
  }
  return segments.join("/");
}

function detectLanguage(filePath: string): { isText: boolean; language: string } {
  const base = filePath.split("/").pop()?.toLowerCase() ?? "";
  if (base === "dockerfile" || base === "makefile" || base === "license" || base === "readme") {
    return { isText: true, language: base };
  }
  const dot = base.lastIndexOf(".");
  if (dot < 0) return { isText: false, language: "binary" };
  const ext = base.slice(dot + 1);
  if (TEXT_EXTENSIONS.has(ext)) {
    return { isText: true, language: ext };
  }
  return { isText: false, language: ext || "binary" };
}

function looksBinary(data: Uint8Array): boolean {
  const sampleLen = Math.min(data.length, 4096);
  let nullBytes = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (data[i] === 0) nullBytes++;
  }
  return nullBytes > 0;
}

export interface InspectedZipResult {
  files: SubmissionFileEntry[];
  totalUncompressedBytes: number;
  skippedCount: number;
}

export function inspectCodeZipBuffer(zipBytes: Uint8Array): InspectedZipResult {
  const entries = unzipSync(zipBytes);
  const files: SubmissionFileEntry[] = [];
  let totalBytes = 0;
  let skippedCount = 0;

  for (const [rawName, data] of Object.entries(entries)) {
    if (rawName.endsWith("/")) continue;

    const safePath = sanitizeArchiveEntryPath(rawName);
    if (!safePath) {
      throw new Error(`Unsafe path detected in archive: ${rawName}`);
    }

    if (shouldIgnoreZipPath(safePath)) {
      skippedCount++;
      continue;
    }

    if (files.length >= MAX_FILE_COUNT) {
      throw new Error(`Archive exceeds maximum file limit (${MAX_FILE_COUNT})`);
    }

    totalBytes += data.byteLength;
    if (totalBytes > MAX_EXTRACTED_BYTES) {
      throw new Error("Archive exceeds maximum uncompressed size limit (100 MB)");
    }

    const detected = detectLanguage(safePath);
    const isText = detected.isText && !looksBinary(data);

    files.push({
      path: safePath,
      size: data.byteLength,
      isText,
      language: detected.language,
    });
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, totalUncompressedBytes: totalBytes, skippedCount };
}

export function readFileFromZipBuffer(
  zipBytes: Uint8Array,
  targetPath: string
): { content: string; truncated: boolean; size: number } | null {
  const safeTarget = sanitizeArchiveEntryPath(targetPath);
  if (!safeTarget) return null;

  const entries = unzipSync(zipBytes);
  for (const [rawName, data] of Object.entries(entries)) {
    if (rawName.endsWith("/")) continue;
    const safePath = sanitizeArchiveEntryPath(rawName);
    if (safePath === safeTarget) {
      if (looksBinary(data)) {
        return { content: "[Binary file preview not supported]", truncated: false, size: data.byteLength };
      }
      const truncated = data.byteLength > MAX_PREVIEW_BYTES;
      const slice = truncated ? data.subarray(0, MAX_PREVIEW_BYTES) : data;
      return {
        content: new TextDecoder("utf-8", { fatal: false }).decode(slice),
        truncated,
        size: data.byteLength,
      };
    }
  }
  return null;
}
