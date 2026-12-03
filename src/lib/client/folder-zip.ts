import { zipSync } from "fflate";

const IGNORED_DIRS = new Set([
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
  ".turbo",
  ".cache",
]);

const MAX_SINGLE_FILE_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_FILES = 1500;

function shouldSkipPath(relPath: string): boolean {
  const parts = relPath.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts.some((p) => IGNORED_DIRS.has(p));
}

export interface PackedFolderResult {
  zipFile: File;
  includedFiles: number;
  skippedFiles: number;
  samplePaths: string[];
}

export async function packFileListToZip(
  fileList: Array<{ relPath: string; file: File }>,
  archiveName = "project-submission.zip"
): Promise<PackedFolderResult> {
  const entries: Record<string, Uint8Array> = {};
  let includedFiles = 0;
  let skippedFiles = 0;
  const samplePaths: string[] = [];

  for (const item of fileList) {
    const cleanPath = item.relPath.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!cleanPath || shouldSkipPath(cleanPath)) {
      skippedFiles++;
      continue;
    }
    if (item.file.size > MAX_SINGLE_FILE_BYTES || includedFiles >= MAX_TOTAL_FILES) {
      skippedFiles++;
      continue;
    }
    const buf = new Uint8Array(await item.file.arrayBuffer());
    entries[cleanPath] = buf;
    includedFiles++;
    if (samplePaths.length < 8) {
      samplePaths.push(cleanPath);
    }
  }

  if (includedFiles === 0) {
    throw new Error("过滤依赖和构建目录后未找到可上传的源码文件");
  }

  const zipped = zipSync(entries, { level: 6 });
  const zipBlob = new Blob([new Uint8Array(zipped)], { type: "application/zip" });
  const zipFile = new File([zipBlob], archiveName, { type: "application/zip" });
  return { zipFile, includedFiles, skippedFiles, samplePaths };
}

async function readEntryRecursively(
  entry: FileSystemEntry,
  prefix = ""
): Promise<Array<{ relPath: string; file: File }>> {
  const currentPath = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (shouldSkipPath(currentPath)) return [];

  if (entry.isFile) {
    const fileEntry = entry as FileSystemFileEntry;
    const file = await new Promise<File>((resolve, reject) => {
      fileEntry.file(resolve, reject);
    });
    return [{ relPath: currentPath, file }];
  }

  if (entry.isDirectory) {
    const dirEntry = entry as FileSystemDirectoryEntry;
    const reader = dirEntry.createReader();
    const allChildren: FileSystemEntry[] = [];
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (batch.length === 0) break;
      allChildren.push(...batch);
    }
    const collected: Array<{ relPath: string; file: File }> = [];
    for (const child of allChildren) {
      const sub = await readEntryRecursively(child, currentPath);
      collected.push(...sub);
    }
    return collected;
  }

  return [];
}

export async function extractDroppedItems(
  dataTransfer: DataTransfer
): Promise<{ singleZip?: File; folderFiles?: Array<{ relPath: string; file: File }>; rootName: string }> {
  const items = Array.from(dataTransfer.items || []);
  const entries = items
    .map((it) => it.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => Boolean(e));

  if (entries.length === 1 && entries[0].isFile && entries[0].name.toLowerCase().endsWith(".zip")) {
    const f = dataTransfer.files[0];
    if (f) return { singleZip: f, rootName: f.name };
  }

  if (entries.length > 0) {
    const collected: Array<{ relPath: string; file: File }> = [];
    for (const entry of entries) {
      const files = await readEntryRecursively(entry);
      collected.push(...files);
    }
    return { folderFiles: collected, rootName: `${entries[0].name || "submission"}.zip` };
  }

  const rawFiles = Array.from(dataTransfer.files || []);
  if (rawFiles.length === 1 && rawFiles[0].name.toLowerCase().endsWith(".zip")) {
    return { singleZip: rawFiles[0], rootName: rawFiles[0].name };
  }
  return {
    folderFiles: rawFiles.map((f) => ({
      relPath: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
      file: f,
    })),
    rootName: "submission.zip",
  };
}
