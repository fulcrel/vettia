import { getConfig } from "./config";
import { recordAuditLog } from "./auth";
import { generateId, generateSecretToken, sha256Hex } from "./crypto";
import { inTransaction, queryAll, queryOne, runSql } from "./db";
import { enqueueSessionProcessing, triggerInProcessWorkerDrain } from "./processor";
import { ensureSeeded } from "./seed";
import { storage } from "./storage";
import type {
  CandidateProblemView,
  ChecklistItem,
  InterviewSessionRecord,
  ProblemRecord,
  ProblemSnapshot,
  TargetLevel,
} from "./types";

export function toCandidateProblemView(snapshot: ProblemSnapshot): CandidateProblemView {
  return {
    id: snapshot.id,
    slug: snapshot.slug,
    title: snapshot.title,
    summary: snapshot.summary,
    description_md: snapshot.description_md,
    checklist: snapshot.checklist,
    duration_minutes: snapshot.duration_minutes,
  };
}

export class DomainError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number
  ) {
    super(message);
  }
}

export function buildInviteMessage(params: {
  candidateName: string;
  problemTitle: string;
  durationMinutes: number;
  inviteUrl: string;
  expiresAtIso: string;
}): string {
  const expireText = new Date(params.expiresAtIso).toLocaleString("zh-CN", {
    hour12: false,
    timeZone: "Asia/Shanghai",
  });
  return [
    `${params.candidateName} 你好，`,
    `邀请你参加技术一面（AI 协作实战），题目方向：${params.problemTitle}。`,
    "",
    `面试链接（一次性有效，请勿转发）：${params.inviteUrl}`,
    `链接有效期至：${expireText}`,
    `考试时长：最长 ${params.durationMinutes} 分钟（完成后可随时提前结束）`,
    "",
    "注意事项：",
    "1. 请使用桌面端 Chrome 或 Edge 浏览器打开链接，系统会在开始前引导开启全屏录屏（建议提前开启系统勿扰模式并关闭个人聊天软件）。",
    "2. 全程不限编程语言与技术栈，可使用你熟悉的 IDE 与任意 AI 编程工具，本地跑通即可，无需线上部署。",
    "3. 建议预留最后 3~5 分钟在录屏内按清单演示本地运行效果，并打包上传代码后点击结束。",
  ].join("\n");
}

export function createInterviewSession(params: {
  problemId: string;
  candidateName: string;
  candidateRole?: string;
  candidateEmail?: string;
  targetLevel?: TargetLevel;
  expiresInHours: number;
  durationMinutes?: number;
  adminId: string;
  ipAddress?: string;
  baseUrl?: string;
}) {
  ensureSeeded();
  const problem = queryOne<ProblemRecord>("SELECT * FROM problems WHERE id = ?", params.problemId);
  if (!problem) {
    throw new DomainError("PROBLEM_NOT_FOUND", "Selected problem does not exist", 404);
  }

  const cfg = getConfig();
  const now = new Date();
  const nowIso = now.toISOString();
  const durationMinutes = params.durationMinutes || problem.duration_minutes || 60;
  const inviteExpiresAt = new Date(now.getTime() + params.expiresInHours * 3600 * 1000).toISOString();
  const retentionExpiresAt = new Date(
    now.getTime() + cfg.defaultRetentionDays * 86400 * 1000
  ).toISOString();

  const sessionId = generateId("sess");
  const inviteToken = generateSecretToken(32);
  const snapshot: ProblemSnapshot = {
    id: problem.id,
    slug: problem.slug,
    title: problem.title,
    summary: problem.summary,
    description_md: problem.description_md,
    hidden_rubric: problem.hidden_rubric || "",
    checklist: JSON.parse(problem.checklist_json) as ChecklistItem[],
    duration_minutes: durationMinutes,
  };

  const targetLevel: TargetLevel = params.targetLevel || "senior";

  inTransaction(() => {
    runSql(
      `INSERT INTO interview_sessions (
         id, problem_id, problem_snapshot_json, candidate_name, candidate_role, candidate_email, target_level,
         invite_token_hash, invite_expires_at, status, duration_minutes, retention_expires_at,
         created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'CREATED', ?, ?, ?, ?, ?)`,
      sessionId,
      problem.id,
      JSON.stringify(snapshot),
      params.candidateName.trim(),
      (params.candidateRole || "").trim(),
      (params.candidateEmail || "").trim(),
      targetLevel,
      sha256Hex(inviteToken),
      inviteExpiresAt,
      durationMinutes,
      retentionExpiresAt,
      params.adminId,
      nowIso,
      nowIso
    );
    recordAuditLog({
      actorType: "admin",
      actorId: params.adminId,
      action: "session.created",
      targetType: "interview_session",
      targetId: sessionId,
      meta: {
        problem_id: problem.id,
        candidate_name: params.candidateName.trim(),
        target_level: targetLevel,
        expires_in_hours: params.expiresInHours,
      },
      ipAddress: params.ipAddress,
    });
  });

  const origin = (params.baseUrl || cfg.appBaseUrl).replace(/\/+$/, "");
  const inviteUrl = `${origin}/i/${inviteToken}`;
  const inviteMessage = buildInviteMessage({
    candidateName: params.candidateName.trim(),
    problemTitle: problem.title,
    durationMinutes,
    inviteUrl,
    expiresAtIso: inviteExpiresAt,
  });

  const session = queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE id = ?",
    sessionId
  )!;

  return { session, inviteToken, inviteUrl, inviteMessage };
}

export function rotateSessionInviteLink(params: {
  sessionId: string;
  expiresInHours: number;
  adminId: string;
  ipAddress?: string;
  baseUrl?: string;
}) {
  ensureSeeded();
  const session = queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE id = ?",
    params.sessionId
  );
  if (!session) {
    throw new DomainError("SESSION_NOT_FOUND", "Interview session not found", 404);
  }
  if (["SUBMITTED", "PROCESSING", "COMPLETED", "PARTIAL_READY"].includes(session.status)) {
    throw new DomainError("SESSION_ALREADY_FINISHED", "Cannot rotate link for a finished session", 409);
  }

  const cfg = getConfig();
  const now = new Date();
  const nowIso = now.toISOString();
  const newToken = generateSecretToken(32);
  const newExpiresAt = new Date(now.getTime() + params.expiresInHours * 3600 * 1000).toISOString();
  const nextStatus = session.status === "EXPIRED" || session.status === "ABORTED" ? "CREATED" : session.status;

  inTransaction(() => {
    runSql(
      `UPDATE interview_sessions
       SET invite_token_hash = ?, invite_expires_at = ?, invite_redeemed_at = NULL,
           candidate_cookie_hash = NULL, status = ?, updated_at = ?
       WHERE id = ?`,
      sha256Hex(newToken),
      newExpiresAt,
      nextStatus,
      nowIso,
      session.id
    );
    recordAuditLog({
      actorType: "admin",
      actorId: params.adminId,
      action: "session.link_rotated",
      targetType: "interview_session",
      targetId: session.id,
      meta: { previous_status: session.status, expires_in_hours: params.expiresInHours },
      ipAddress: params.ipAddress,
    });
  });

  const snapshot = JSON.parse(session.problem_snapshot_json) as ProblemSnapshot;
  const origin = (params.baseUrl || cfg.appBaseUrl).replace(/\/+$/, "");
  const inviteUrl = `${origin}/i/${newToken}`;
  const inviteMessage = buildInviteMessage({
    candidateName: session.candidate_name,
    problemTitle: snapshot.title,
    durationMinutes: session.duration_minutes,
    inviteUrl,
    expiresAtIso: newExpiresAt,
  });

  return { inviteToken: newToken, inviteUrl, inviteExpiresAt: newExpiresAt, inviteMessage };
}

export function inspectInviteLink(inviteToken: string): {
  state: "READY" | "EXPIRED" | "REDEEMED" | "ABORTED" | "NOT_FOUND";
  session?: InterviewSessionRecord;
} {
  ensureSeeded();
  if (!inviteToken || inviteToken.length < 16) {
    return { state: "NOT_FOUND" };
  }
  const session = queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE invite_token_hash = ?",
    sha256Hex(inviteToken)
  );
  if (!session) return { state: "NOT_FOUND" };
  if (session.status === "ABORTED") return { state: "ABORTED", session };
  if (session.invite_redeemed_at || ["SUBMITTED", "PROCESSING", "COMPLETED", "PARTIAL_READY"].includes(session.status)) {
    return { state: "REDEEMED", session };
  }
  if (new Date(session.invite_expires_at).getTime() <= Date.now()) {
    if (session.status === "CREATED" || session.status === "PRECHECK") {
      runSql(
        "UPDATE interview_sessions SET status = 'EXPIRED', updated_at = ? WHERE id = ?",
        new Date().toISOString(),
        session.id
      );
    }
    return { state: "EXPIRED", session };
  }
  return { state: "READY", session };
}

export function redeemInviteAndStartSession(params: {
  inviteToken: string;
  hasMicrophone: boolean;
  consentAccepted: boolean;
  ipAddress?: string;
}) {
  ensureSeeded();
  if (!params.consentAccepted) {
    throw new DomainError("CONSENT_REQUIRED", "Privacy consent must be accepted before starting", 400);
  }

  return inTransaction(() => {
    const session = queryOne<InterviewSessionRecord>(
      "SELECT * FROM interview_sessions WHERE invite_token_hash = ?",
      sha256Hex(params.inviteToken)
    );
    if (!session) {
      throw new DomainError("INVITE_NOT_FOUND", "Interview link is invalid", 404);
    }
    if (session.status === "ABORTED") {
      throw new DomainError("SESSION_ABORTED", "Interview link has been revoked", 410);
    }
    if (session.invite_redeemed_at) {
      throw new DomainError(
        "INVITE_ALREADY_USED",
        "This one-time interview link has already been redeemed",
        410
      );
    }
    const now = new Date();
    const nowIso = now.toISOString();
    if (new Date(session.invite_expires_at).getTime() <= now.getTime()) {
      runSql(
        "UPDATE interview_sessions SET status = 'EXPIRED', updated_at = ? WHERE id = ?",
        nowIso,
        session.id
      );
      throw new DomainError("INVITE_EXPIRED", "This interview link has expired", 410);
    }

    const cfg = getConfig();
    const isResumingAfterRotation = Boolean(session.started_at && session.deadline_at);
    const startedAt = isResumingAfterRotation ? session.started_at! : nowIso;
    const deadlineAt = isResumingAfterRotation
      ? session.deadline_at!
      : new Date(now.getTime() + session.duration_minutes * 60 * 1000).toISOString();

    if (new Date(deadlineAt).getTime() + cfg.gracePeriodSeconds * 1000 <= now.getTime()) {
      throw new DomainError("SESSION_TIMEOUT", "Interview coding time has already elapsed", 410);
    }

    const cookieToken = generateSecretToken(32);
    const cookieExpiresAt = new Date(
      new Date(deadlineAt).getTime() + (cfg.gracePeriodSeconds + 600) * 1000
    ).toISOString();

    runSql(
      `UPDATE interview_sessions
       SET status = 'CODING',
           invite_redeemed_at = ?,
           candidate_cookie_hash = ?,
           started_at = ?,
           deadline_at = ?,
           consent_accepted_at = COALESCE(consent_accepted_at, ?),
           has_microphone = ?,
           updated_at = ?
       WHERE id = ?`,
      nowIso,
      sha256Hex(cookieToken),
      startedAt,
      deadlineAt,
      nowIso,
      params.hasMicrophone ? 1 : 0,
      nowIso,
      session.id
    );

    runSql(
      `INSERT INTO behavior_events (id, session_id, event_type, offset_ms, payload_json, occurred_at)
       VALUES (?, ?, 'screen_share_started', ?, ?, ?)`,
      generateId("evt"),
      session.id,
      Math.max(0, now.getTime() - new Date(startedAt).getTime()),
      JSON.stringify({ has_microphone: params.hasMicrophone, resumed: isResumingAfterRotation }),
      nowIso
    );

    recordAuditLog({
      actorType: "candidate",
      actorId: session.id,
      action: "session.started",
      targetType: "interview_session",
      targetId: session.id,
      meta: { has_microphone: params.hasMicrophone, resumed: isResumingAfterRotation },
      ipAddress: params.ipAddress,
    });

    const updated = queryOne<InterviewSessionRecord>(
      "SELECT * FROM interview_sessions WHERE id = ?",
      session.id
    )!;

    return { session: updated, cookieToken, cookieExpiresAt };
  });
}

export function finishCandidateSession(params: {
  sessionId: string;
  reason?: string;
  ipAddress?: string;
  triggerWorker?: boolean;
}) {
  ensureSeeded();
  const result = inTransaction(() => {
    const session = queryOne<InterviewSessionRecord>(
      "SELECT * FROM interview_sessions WHERE id = ?",
      params.sessionId
    );
    if (!session) {
      throw new DomainError("SESSION_NOT_FOUND", "Session not found", 404);
    }
    if (["SUBMITTED", "PROCESSING", "COMPLETED", "PARTIAL_READY"].includes(session.status)) {
      return { session, alreadyFinished: true };
    }
    const nowIso = new Date().toISOString();
    runSql(
      `UPDATE interview_sessions
       SET status = 'SUBMITTED',
           submitted_at = COALESCE(submitted_at, ?),
           candidate_cookie_hash = NULL,
           updated_at = ?
       WHERE id = ?`,
      nowIso,
      nowIso,
      session.id
    );
    runSql(
      `UPDATE recording_segments
       SET status = CASE WHEN status = 'RECORDING' THEN 'UPLOADED' ELSE status END,
           ended_at = COALESCE(ended_at, ?)
       WHERE session_id = ?`,
      nowIso,
      session.id
    );

    const startedMs = session.started_at ? new Date(session.started_at).getTime() : Date.now();
    runSql(
      `INSERT INTO behavior_events (id, session_id, event_type, offset_ms, payload_json, occurred_at)
       VALUES (?, ?, 'interview_finished', ?, ?, ?)`,
      generateId("evt"),
      session.id,
      Math.max(0, Date.now() - startedMs),
      JSON.stringify({ reason: params.reason || "candidate_submitted" }),
      nowIso
    );

    enqueueSessionProcessing(session.id);

    recordAuditLog({
      actorType: "candidate",
      actorId: session.id,
      action: "session.finished",
      targetType: "interview_session",
      targetId: session.id,
      meta: { reason: params.reason || "candidate_submitted" },
      ipAddress: params.ipAddress,
    });

    const updated = queryOne<InterviewSessionRecord>(
      "SELECT * FROM interview_sessions WHERE id = ?",
      session.id
    )!;
    return { session: updated, alreadyFinished: false };
  });

  if (!result.alreadyFinished && params.triggerWorker !== false) {
    triggerInProcessWorkerDrain();
  }
  return result;
}

export async function purgeSessionMedia(params: {
  sessionId: string;
  adminId: string;
  ipAddress?: string;
}): Promise<{ deletedFiles: number }> {
  ensureSeeded();
  const session = queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE id = ?",
    params.sessionId
  );
  if (!session) {
    throw new DomainError("SESSION_NOT_FOUND", "Session not found", 404);
  }

  const deletedFiles = await storage.deletePrefix(`sessions/${session.id}`);
  const nowIso = new Date().toISOString();

  inTransaction(() => {
    runSql(
      `UPDATE recording_segments
       SET status = 'DELETED', merged_key = NULL, total_bytes = 0, error_message = 'Media purged by admin'
       WHERE session_id = ?`,
      session.id
    );
    runSql("DELETE FROM recording_chunks WHERE session_id = ?", session.id);
    runSql("DELETE FROM recording_snapshots WHERE session_id = ?", session.id);
    runSql("UPDATE interview_sessions SET updated_at = ? WHERE id = ?", nowIso, session.id);
    recordAuditLog({
      actorType: "admin",
      actorId: params.adminId,
      action: "session.media_purged",
      targetType: "interview_session",
      targetId: session.id,
      meta: { deleted_files: deletedFiles },
      ipAddress: params.ipAddress,
    });
  });

  return { deletedFiles };
}

export async function cleanupExpiredMedia(adminId: string, ipAddress?: string): Promise<{
  sessionsCleaned: number;
  deletedFiles: number;
}> {
  ensureSeeded();
  const nowIso = new Date().toISOString();
  const expired = queryAll<{ id: string }>(
    `SELECT DISTINCT s.id
     FROM interview_sessions s
     JOIN recording_segments seg ON seg.session_id = s.id
     WHERE s.retention_expires_at IS NOT NULL
       AND s.retention_expires_at <= ?
       AND seg.status != 'DELETED'`,
    nowIso
  );

  let totalDeleted = 0;
  for (const row of expired) {
    const res = await purgeSessionMedia({ sessionId: row.id, adminId, ipAddress });
    totalDeleted += res.deletedFiles;
  }
  return { sessionsCleaned: expired.length, deletedFiles: totalDeleted };
}
