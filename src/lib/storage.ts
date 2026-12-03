import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { getConfig } from "./config";

export interface StorageStat {
  size: number;
}

export interface StorageAdapter {
  putBuffer(key: string, data: Buffer | Uint8Array): Promise<void>;
  getBuffer(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  stat(key: string): Promise<StorageStat | null>;
  createReadStream(key: string, options?: { start?: number; end?: number }): fs.ReadStream;
  deleteKey(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<number>;
  getLocalPath(key: string): string;
}

function sanitizeKey(key: string): string {
  const normalized = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || normalized.includes("\0")) {
    throw new Error(`Invalid storage key: ${key}`);
  }
  return normalized;
}

class LocalDiskStorage implements StorageAdapter {
  private get root(): string {
    return getConfig().storageDir;
  }

  getLocalPath(key: string): string {
    const clean = sanitizeKey(key);
    const full = path.resolve(this.root, clean);
    const rootWithSep = this.root.endsWith(path.sep) ? this.root : `${this.root}${path.sep}`;
    if (full !== this.root && !full.startsWith(rootWithSep)) {
      throw new Error(`Storage path traversal blocked: ${key}`);
    }
    return full;
  }

  async putBuffer(key: string, data: Buffer | Uint8Array): Promise<void> {
    const fullPath = this.getLocalPath(key);
    await fsp.mkdir(path.dirname(fullPath), { recursive: true });
    const tmpPath = `${fullPath}.tmp.${process.pid}.${Date.now()}`;
    await fsp.writeFile(tmpPath, data);
    await fsp.rename(tmpPath, fullPath);
  }

  async getBuffer(key: string): Promise<Buffer> {
    return fsp.readFile(this.getLocalPath(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fsp.access(this.getLocalPath(key));
      return true;
    } catch {
      return false;
    }
  }

  async stat(key: string): Promise<StorageStat | null> {
    try {
      const s = await fsp.stat(this.getLocalPath(key));
      return { size: s.size };
    } catch {
      return null;
    }
  }

  createReadStream(key: string, options?: { start?: number; end?: number }): fs.ReadStream {
    return fs.createReadStream(this.getLocalPath(key), options);
  }

  async deleteKey(key: string): Promise<void> {
    try {
      await fsp.unlink(this.getLocalPath(key));
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
    }
  }

  async deletePrefix(prefix: string): Promise<number> {
    const fullDir = this.getLocalPath(prefix);
    try {
      const stat = await fsp.stat(fullDir);
      if (stat.isDirectory()) {
        const entries = await fsp.readdir(fullDir, { recursive: true });
        await fsp.rm(fullDir, { recursive: true, force: true });
        return entries.length;
      }
      await fsp.unlink(fullDir);
      return 1;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
        return 0;
      }
      throw err;
    }
  }
}

export const storage: StorageAdapter = new LocalDiskStorage();
