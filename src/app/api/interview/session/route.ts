import { NextResponse } from "next/server";
import { computeSessionTiming, getCandidateSessionByCookie } from "@/lib/auth";
import { queryAll, queryOne } from "@/lib/db";
import { toCandidateProblemView } from "@/lib/sessions";
import type { ProblemSnapshot, SubmissionRecord } from "@/lib/types";

export async function GET() {
  const session = await getCandidateSessionByCookie();
  if (!session) {
    return NextResponse.json({ error: "No active interview session" }, { status: 401 });
  }

  const timing = computeSessionTiming(session);
  const snapshot = JSON.parse(session.problem_snapshot_json) as ProblemSnapshot;
  const latestSubmission = queryOne<SubmissionRecord>(
    "SELECT * FROM submissions WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
    session.id
  );
  const segStats = queryOne<{ segment_count: number; chunk_count: number; total_bytes: number }>(
    `SELECT COUNT(*) as segment_count,
            COALESCE(SUM(chunk_count), 0) as chunk_count,
            COALESCE(SUM(total_bytes), 0) as total_bytes
     FROM recording_segments
     WHERE session_id = ?`,
    session.id
  );
  const snapshotCountRow = queryOne<{ count: number }>(
    "SELECT COUNT(*) as count FROM recording_snapshots WHERE session_id = ?",
    session.id
  );
  const events = queryAll<{ event_type: string; offset_ms: number }>(
    "SELECT event_type, offset_ms FROM behavior_events WHERE session_id = ? ORDER BY offset_ms ASC",
    session.id
  );

  return NextResponse.json({
    session: {
      id: session.id,
      candidateName: session.candidate_name,
      candidateRole: session.candidate_role,
      status: session.status,
      durationMinutes: session.duration_minutes,
      startedAt: session.started_at,
      deadlineAt: session.deadline_at,
      submittedAt: session.submitted_at,
      hasMicrophone: session.has_microphone === 1,
    },
    problem: toCandidateProblemView(snapshot),
    timing,
    recording: {
      segmentCount: segStats?.segment_count ?? 0,
      chunkCount: segStats?.chunk_count ?? 0,
      totalBytes: segStats?.total_bytes ?? 0,
      snapshotCount: snapshotCountRow?.count ?? 0,
    },
    latestSubmission: latestSubmission
      ? {
          id: latestSubmission.id,
          filename: latestSubmission.filename,
          sizeBytes: latestSubmission.size_bytes,
          fileCount: latestSubmission.file_count,
          candidateNotes: latestSubmission.candidate_notes,
          createdAt: latestSubmission.created_at,
        }
      : null,
    demoMarked: events.some((e) => e.event_type === "demo_started"),
  });
}
