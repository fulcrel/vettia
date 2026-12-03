import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdmin, getClientIp } from "@/lib/auth";
import { queryAll } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import { createInterviewSession, DomainError } from "@/lib/sessions";

const createSessionSchema = z.object({
  problemId: z.string().min(1),
  candidateName: z.string().trim().min(1, "请填写候选人姓名").max(80),
  candidateRole: z.string().trim().max(80).optional(),
  candidateEmail: z.string().trim().max(120).optional(),
  targetLevel: z.enum(["mid", "senior", "staff"]).default("senior"),
  expiresInHours: z.number().min(1).max(24 * 30).default(72),
  durationMinutes: z.number().int().min(10).max(180).optional(),
});

export async function GET(req: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  ensureSeeded();

  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "";
  const decision = url.searchParams.get("decision") || "";
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();

  const where: string[] = [];
  const params: (string | number)[] = [];
  if (status && status !== "ALL") {
    where.push("s.status = ?");
    params.push(status);
  }
  if (decision && decision !== "ALL") {
    where.push("s.human_decision = ?");
    params.push(decision);
  }
  if (q) {
    where.push("(LOWER(s.candidate_name) LIKE ? OR LOWER(s.candidate_role) LIKE ? OR LOWER(s.candidate_email) LIKE ?)");
    const like = `%${q}%`;
    params.push(like, like, like);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const rows = queryAll<Record<string, unknown>>(
    `SELECT s.id, s.problem_id, s.problem_snapshot_json, s.candidate_name, s.candidate_role, s.candidate_email, s.target_level,
            s.invite_expires_at, s.invite_redeemed_at, s.status, s.duration_minutes,
            s.started_at, s.deadline_at, s.submitted_at, s.completed_at, s.has_microphone,
            s.retention_expires_at, s.human_decision, s.human_notes, s.reviewed_at, s.created_at,
            r.recommendation, r.mode as report_mode, r.red_flags_json,
            (SELECT COUNT(*) FROM recording_segments seg WHERE seg.session_id = s.id AND seg.status != 'DELETED') as segment_count,
            (SELECT COALESCE(SUM(seg.total_bytes), 0) FROM recording_segments seg WHERE seg.session_id = s.id AND seg.status != 'DELETED') as recording_bytes,
            (SELECT COALESCE(SUM(seg.duration_ms), 0) FROM recording_segments seg WHERE seg.session_id = s.id AND seg.status != 'DELETED') as recording_duration_ms,
            (SELECT COUNT(*) FROM submissions sub WHERE sub.session_id = s.id) as submission_count
     FROM interview_sessions s
     LEFT JOIN evaluation_reports r ON r.session_id = s.id
     ${whereSql}
     ORDER BY s.created_at DESC
     LIMIT 200`,
    ...params
  );

  const sessions = rows.map((row) => {
    const snapshot = JSON.parse(String(row.problem_snapshot_json || "{}")) as { title?: string; slug?: string };
    const redFlags = JSON.parse(String(row.red_flags_json || "[]")) as unknown[];
    return {
      id: row.id,
      problem_id: row.problem_id,
      problem_title: snapshot.title || "",
      problem_slug: snapshot.slug || "",
      candidate_name: row.candidate_name,
      candidate_role: row.candidate_role,
      candidate_email: row.candidate_email,
      target_level: row.target_level || "senior",
      invite_expires_at: row.invite_expires_at,
      invite_redeemed_at: row.invite_redeemed_at,
      status: row.status,
      duration_minutes: row.duration_minutes,
      started_at: row.started_at,
      deadline_at: row.deadline_at,
      submitted_at: row.submitted_at,
      completed_at: row.completed_at,
      has_microphone: row.has_microphone === 1,
      retention_expires_at: row.retention_expires_at,
      human_decision: row.human_decision,
      human_notes: row.human_notes,
      reviewed_at: row.reviewed_at,
      created_at: row.created_at,
      recommendation: row.recommendation || null,
      report_mode: row.report_mode || null,
      red_flag_count: redFlags.length,
      segment_count: row.segment_count,
      recording_bytes: row.recording_bytes,
      recording_duration_ms: row.recording_duration_ms,
      submission_count: row.submission_count,
    };
  });

  return NextResponse.json({ sessions });
}

export async function POST(req: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
  }

  const reqOrigin = new URL(req.url).origin;
  try {
    const created = createInterviewSession({
      ...parsed.data,
      adminId: admin.id,
      ipAddress: await getClientIp(),
      baseUrl: reqOrigin,
    });
    return NextResponse.json(
      {
        sessionId: created.session.id,
        inviteUrl: created.inviteUrl,
        inviteExpiresAt: created.session.invite_expires_at,
        inviteMessage: created.inviteMessage,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
  }
}
