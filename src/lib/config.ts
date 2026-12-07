import fs from "node:fs";
import path from "node:path";

function parseIntEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function resolveDbPath(dataDir: string): string {
  if (process.env.DB_PATH) return path.resolve(process.env.DB_PATH);
  const nextPath = path.join(dataDir, "vettia.db");
  const legacyPath = path.join(dataDir, "ai-interview.db");
  if (!fs.existsSync(nextPath) && fs.existsSync(legacyPath)) {
    return legacyPath;
  }
  return nextPath;
}

export function getConfig() {
  const dataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), "data"));
  return {
    appBaseUrl: (process.env.APP_BASE_URL || "http://127.0.0.1:3200").replace(/\/+$/, ""),
    dataDir,
    dbPath: resolveDbPath(dataDir),
    storageDir: path.join(dataDir, "storage"),
    cookieSecure: process.env.COOKIE_SECURE === "true",
    maxChunkBytes: parseIntEnv("MAX_CHUNK_BYTES", 20 * 1024 * 1024),
    maxSessionRecordingBytes: parseIntEnv("MAX_SESSION_RECORDING_BYTES", 1536 * 1024 * 1024),
    maxCodeZipBytes: parseIntEnv("MAX_CODE_ZIP_BYTES", 50 * 1024 * 1024),
    defaultRetentionDays: parseIntEnv("DEFAULT_RETENTION_DAYS", 60),
    gracePeriodSeconds: 180,
    adminSessionTtlHours: 24 * 7,
    openaiApiBaseUrl: (process.env.OPENAI_API_BASE_URL || "").replace(/\/+$/, ""),
    openaiApiKey: process.env.OPENAI_API_KEY || "",
    evalModel: process.env.EVAL_MODEL || "gpt-4.1-mini",
    asrModel: process.env.ASR_MODEL || "whisper-1",
    bootstrapAdminEmail: process.env.ADMIN_EMAIL || "",
    bootstrapAdminPassword: process.env.ADMIN_PASSWORD || "",
  };
}
