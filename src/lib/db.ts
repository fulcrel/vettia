import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getConfig } from "./config";

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS problems (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  description_md TEXT NOT NULL,
  hidden_rubric TEXT NOT NULL DEFAULT '',
  checklist_json TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interview_sessions (
  id TEXT PRIMARY KEY,
  problem_id TEXT NOT NULL REFERENCES problems(id),
  problem_snapshot_json TEXT NOT NULL,
  candidate_name TEXT NOT NULL,
  candidate_role TEXT NOT NULL DEFAULT '',
  candidate_email TEXT NOT NULL DEFAULT '',
  target_level TEXT NOT NULL DEFAULT 'senior',
  invite_token_hash TEXT NOT NULL UNIQUE,
  invite_expires_at TEXT NOT NULL,
  invite_redeemed_at TEXT,
  candidate_cookie_hash TEXT,
  status TEXT NOT NULL DEFAULT 'CREATED',
  duration_minutes INTEGER NOT NULL DEFAULT 60,
  started_at TEXT,
  deadline_at TEXT,
  submitted_at TEXT,
  completed_at TEXT,
  consent_accepted_at TEXT,
  has_microphone INTEGER NOT NULL DEFAULT 0,
  retention_expires_at TEXT,
  human_decision TEXT NOT NULL DEFAULT 'PENDING',
  human_notes TEXT NOT NULL DEFAULT '',
  reviewed_by TEXT,
  reviewed_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_status ON interview_sessions(status);
CREATE INDEX IF NOT EXISTS idx_sessions_cookie ON interview_sessions(candidate_cookie_hash);
CREATE INDEX IF NOT EXISTS idx_sessions_created ON interview_sessions(created_at DESC);

CREATE TABLE IF NOT EXISTS recording_segments (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'video/webm',
  status TEXT NOT NULL DEFAULT 'RECORDING',
  start_offset_ms INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  total_bytes INTEGER NOT NULL DEFAULT 0,
  merged_key TEXT,
  error_message TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(session_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_segments_session ON recording_segments(session_id, seq);

CREATE TABLE IF NOT EXISTS recording_chunks (
  id TEXT PRIMARY KEY,
  segment_id TEXT NOT NULL REFERENCES recording_segments(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  object_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(segment_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_chunks_segment ON recording_chunks(segment_id, chunk_index);

CREATE TABLE IF NOT EXISTS recording_snapshots (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
  offset_ms INTEGER NOT NULL DEFAULT 0,
  object_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snapshots_session ON recording_snapshots(session_id, offset_ms ASC);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  archive_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  file_count INTEGER NOT NULL DEFAULT 0,
  file_manifest_json TEXT NOT NULL DEFAULT '[]',
  candidate_notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_session ON submissions(session_id, created_at DESC);

CREATE TABLE IF NOT EXISTS behavior_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  offset_ms INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL DEFAULT '{}',
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_session ON behavior_events(session_id, offset_ms ASC);

CREATE TABLE IF NOT EXISTS evaluation_reports (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE REFERENCES interview_sessions(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'PENDING',
  mode TEXT NOT NULL DEFAULT 'HEURISTIC_LOCAL',
  recommendation TEXT NOT NULL DEFAULT 'MANUAL_ONLY',
  summary TEXT NOT NULL DEFAULT '',
  scores_json TEXT NOT NULL DEFAULT '{}',
  checklist_json TEXT NOT NULL DEFAULT '[]',
  timeline_json TEXT NOT NULL DEFAULT '[]',
  red_flags_json TEXT NOT NULL DEFAULT '[]',
  transcript_json TEXT NOT NULL DEFAULT '[]',
  code_review_json TEXT NOT NULL DEFAULT '{}',
  data_integrity_json TEXT NOT NULL DEFAULT '{}',
  model_info TEXT NOT NULL DEFAULT '',
  error_message TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS async_jobs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES interview_sessions(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  last_error TEXT,
  locked_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_jobs_status ON async_jobs(status, created_at ASC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  meta_json TEXT NOT NULL DEFAULT '{}',
  ip_address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
`;

function ensureColumnExists(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

interface GlobalDbState {
  db: DatabaseSync | null;
  dbPath: string | null;
  seeded: boolean;
}

const globalForDb = globalThis as unknown as { __aiInterviewDbState?: GlobalDbState };

function getState(): GlobalDbState {
  if (!globalForDb.__aiInterviewDbState) {
    globalForDb.__aiInterviewDbState = { db: null, dbPath: null, seeded: false };
  }
  return globalForDb.__aiInterviewDbState;
}

export function getDb(): DatabaseSync {
  const cfg = getConfig();
  const state = getState();
  if (state.db && state.dbPath === cfg.dbPath) {
    return state.db;
  }

  if (state.db) {
    try {
      state.db.close();
    } catch {
      // ignore close errors on re-init
    }
  }

  fs.mkdirSync(path.dirname(cfg.dbPath), { recursive: true });
  fs.mkdirSync(cfg.storageDir, { recursive: true });

  const db = new DatabaseSync(cfg.dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(SCHEMA_SQL);

  // Idempotent migrations for existing local SQLite databases
  ensureColumnExists(db, "problems", "hidden_rubric", "TEXT NOT NULL DEFAULT ''");
  ensureColumnExists(db, "evaluation_reports", "data_integrity_json", "TEXT NOT NULL DEFAULT '{}'");
  ensureColumnExists(db, "interview_sessions", "target_level", "TEXT NOT NULL DEFAULT 'senior'");

  state.db = db;
  state.dbPath = cfg.dbPath;
  state.seeded = false;
  return db;
}

export function normalizeRow<T>(row: unknown): T | null {
  if (!row || typeof row !== "object") return null;
  return { ...(row as Record<string, unknown>) } as T;
}

export function normalizeRows<T>(rows: unknown[]): T[] {
  return rows.map((row) => ({ ...(row as Record<string, unknown>) }) as T);
}

export function queryOne<T>(sql: string, ...params: (string | number | null | Uint8Array)[]): T | null {
  const db = getDb();
  const stmt = db.prepare(sql);
  return normalizeRow<T>(stmt.get(...params));
}

export function queryAll<T>(sql: string, ...params: (string | number | null | Uint8Array)[]): T[] {
  const db = getDb();
  const stmt = db.prepare(sql);
  return normalizeRows<T>(stmt.all(...params));
}

export function runSql(sql: string, ...params: (string | number | null | Uint8Array)[]): void {
  const db = getDb();
  db.prepare(sql).run(...params);
}

export function inTransaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function closeDbForTests(): void {
  const state = getState();
  if (state.db) {
    state.db.close();
    state.db = null;
    state.dbPath = null;
    state.seeded = false;
  }
}

export function markSeeded(): boolean {
  const state = getState();
  if (state.seeded) return true;
  state.seeded = true;
  return false;
}
