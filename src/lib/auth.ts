import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { getConfig } from "./config";
import { generateId, generateSecretToken, sha256Hex } from "./crypto";
import { queryOne, runSql } from "./db";
import { ensureSeeded } from "./seed";
import type { InterviewSessionRecord } from "./types";

export const ADMIN_COOKIE_NAME = "ai_interview_admin_sid";
export const CANDIDATE_COOKIE_NAME = "ai_interview_candidate_sid";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  created_at: string;
}

export async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return h.get("x-real-ip") || "127.0.0.1";
}

export function recordAuditLog(params: {
  actorType: "admin" | "candidate" | "system";
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  meta?: Record<string, unknown>;
  ipAddress?: string;
}): void {
  runSql(
    `INSERT INTO audit_logs (id, actor_type, actor_id, action, target_type, target_id, meta_json, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    generateId("aud"),
    params.actorType,
    params.actorId,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.meta ?? {}),
    params.ipAddress ?? "",
    new Date().toISOString()
  );
}

export function hasAnyAdminUser(): boolean {
  ensureSeeded();
  const row = queryOne<{ count: number }>("SELECT COUNT(*) as count FROM admin_users");
  return (row?.count ?? 0) > 0;
}

export function createAdminSession(adminUserId: string): { token: string; expiresAt: string } {
  const cfg = getConfig();
  const token = generateSecretToken(32);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + cfg.adminSessionTtlHours * 3600 * 1000).toISOString();
  runSql(
    `INSERT INTO admin_sessions (id, admin_user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    generateId("asess"),
    adminUserId,
    sha256Hex(token),
    expiresAt,
    now.toISOString()
  );
  return { token, expiresAt };
}

export function setAdminSessionCookie(res: NextResponse, token: string, expiresAt: string): void {
  const cfg = getConfig();
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cfg.cookieSecure,
    path: "/",
    expires: new Date(expiresAt),
  });
}

export function clearAdminSessionCookie(res: NextResponse): void {
  const cfg = getConfig();
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: cfg.cookieSecure,
    path: "/",
    maxAge: 0,
  });
}

export async function getAuthenticatedAdmin(): Promise<AdminUser | null> {
  ensureSeeded();
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return null;

  const row = queryOne<AdminUser & { expires_at: string }>(
    `SELECT u.id, u.email, u.name, u.created_at, s.expires_at
     FROM admin_sessions s
     JOIN admin_users u ON u.id = s.admin_user_id
     WHERE s.token_hash = ?`,
    sha256Hex(token)
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    runSql("DELETE FROM admin_sessions WHERE token_hash = ?", sha256Hex(token));
    return null;
  }
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    created_at: row.created_at,
  };
}

export function setCandidateSessionCookie(
  res: NextResponse,
  cookieToken: string,
  expiresAtIso: string
): void {
  const cfg = getConfig();
  res.cookies.set(CANDIDATE_COOKIE_NAME, cookieToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: cfg.cookieSecure,
    path: "/",
    expires: new Date(expiresAtIso),
  });
}

export async function getCandidateSessionByCookie(): Promise<InterviewSessionRecord | null> {
  ensureSeeded();
  const cookieStore = await cookies();
  const raw = cookieStore.get(CANDIDATE_COOKIE_NAME)?.value;
  if (!raw) return null;
  return queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE candidate_cookie_hash = ?",
    sha256Hex(raw)
  );
}

export function getCandidateSessionByInviteToken(inviteToken: string): InterviewSessionRecord | null {
  ensureSeeded();
  if (!inviteToken || inviteToken.length < 16) return null;
  return queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE invite_token_hash = ?",
    sha256Hex(inviteToken)
  );
}

export function computeSessionTiming(session: InterviewSessionRecord) {
  const cfg = getConfig();
  const now = Date.now();
  const startedMs = session.started_at ? new Date(session.started_at).getTime() : null;
  const deadlineMs = session.deadline_at ? new Date(session.deadline_at).getTime() : null;
  const graceEndMs = deadlineMs ? deadlineMs + cfg.gracePeriodSeconds * 1000 : null;

  const remainingSeconds = deadlineMs ? Math.max(0, Math.ceil((deadlineMs - now) / 1000)) : session.duration_minutes * 60;
  const graceRemainingSeconds = graceEndMs ? Math.max(0, Math.ceil((graceEndMs - now) / 1000)) : 0;
  const elapsedMs = startedMs ? Math.max(0, now - startedMs) : 0;
  const withinUploadWindow =
    session.status === "CODING" && (graceEndMs === null || now <= graceEndMs);

  return {
    remainingSeconds,
    graceRemainingSeconds,
    inGracePeriod: deadlineMs !== null && now > deadlineMs && graceEndMs !== null && now <= graceEndMs,
    expiredCodingWindow: graceEndMs !== null && now > graceEndMs,
    elapsedMs,
    withinUploadWindow,
  };
}
