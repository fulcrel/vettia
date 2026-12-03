import { NextResponse } from "next/server";
import { getAuthenticatedAdmin, getClientIp, recordAuditLog } from "@/lib/auth";
import { queryAll, queryOne, runSql } from "@/lib/db";
import type {
  BehaviorEventRecord,
  EvaluationReportRecord,
  InterviewSessionRecord,
  RecordingSegmentRecord,
  RecordingSnapshotRecord,
  SubmissionRecord,
} from "@/lib/types";

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const session = queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE id = ?",
    id
  );
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const segments = queryAll<RecordingSegmentRecord>(
    "SELECT * FROM recording_segments WHERE session_id = ? ORDER BY seq ASC",
    id
  );
  const snapshots = queryAll<RecordingSnapshotRecord>(
    "SELECT * FROM recording_snapshots WHERE session_id = ? ORDER BY offset_ms ASC",
    id
  );
  const submissions = queryAll<SubmissionRecord>(
    "SELECT * FROM submissions WHERE session_id = ? ORDER BY created_at DESC",
    id
  );
  const events = queryAll<BehaviorEventRecord>(
    "SELECT * FROM behavior_events WHERE session_id = ? ORDER BY offset_ms ASC",
    id
  );
  const report = queryOne<EvaluationReportRecord>(
    "SELECT * FROM evaluation_reports WHERE session_id = ?",
    id
  );
  const audits = queryAll<Record<string, unknown>>(
    "SELECT * FROM audit_logs WHERE target_id = ? ORDER BY created_at DESC LIMIT 50",
    id
  );

  return NextResponse.json({
    session: {
      id: session.id,
      problem_id: session.problem_id,
      problem: JSON.parse(session.problem_snapshot_json),
      candidate_name: session.candidate_name,
      candidate_role: session.candidate_role,
      candidate_email: session.candidate_email,
      target_level: session.target_level || "senior",
      invite_expires_at: session.invite_expires_at,
      invite_redeemed_at: session.invite_redeemed_at,
      status: session.status,
      duration_minutes: session.duration_minutes,
      started_at: session.started_at,
      deadline_at: session.deadline_at,
      submitted_at: session.submitted_at,
      completed_at: session.completed_at,
      consent_accepted_at: session.consent_accepted_at,
      has_microphone: session.has_microphone === 1,
      retention_expires_at: session.retention_expires_at,
      human_decision: session.human_decision,
      human_notes: session.human_notes,
      reviewed_by: session.reviewed_by,
      reviewed_at: session.reviewed_at,
      created_at: session.created_at,
    },
    segments,
    snapshots,
    submissions: submissions.map((s) => ({
      ...s,
      files: JSON.parse(s.file_manifest_json || "[]"),
    })),
    events: events.map((e) => ({
      ...e,
      payload: JSON.parse(e.payload_json || "{}"),
    })),
    report: report
      ? {
          ...report,
          scores: JSON.parse(report.scores_json || "{}"),
          checklist: JSON.parse(report.checklist_json || "[]"),
          timeline: JSON.parse(report.timeline_json || "[]"),
          red_flags: JSON.parse(report.red_flags_json || "[]"),
          transcript: JSON.parse(report.transcript_json || "[]"),
          code_review: JSON.parse(report.code_review_json || "{}"),
          data_integrity: JSON.parse(report.data_integrity_json || "{}"),
        }
      : null,
    audits,
  });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const session = queryOne<InterviewSessionRecord>(
    "SELECT * FROM interview_sessions WHERE id = ?",
    id
  );
  if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const now = new Date().toISOString();
  runSql(
    `UPDATE interview_sessions
     SET status = 'ABORTED', candidate_cookie_hash = NULL, updated_at = ?
     WHERE id = ?`,
    now,
    id
  );

  recordAuditLog({
    actorType: "admin",
    actorId: admin.id,
    action: "session.aborted",
    targetType: "interview_session",
    targetId: id,
    ipAddress: await getClientIp(),
  });

  return NextResponse.json({ ok: true });
}
