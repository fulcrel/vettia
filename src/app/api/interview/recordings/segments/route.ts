import { NextResponse } from "next/server";
import { z } from "zod";
import { computeSessionTiming, getCandidateSessionByCookie } from "@/lib/auth";
import { generateId } from "@/lib/crypto";
import { queryOne, runSql } from "@/lib/db";

const segmentSchema = z.object({
  mimeType: z.string().max(120).default("video/webm"),
});

export async function POST(req: Request) {
  const session = await getCandidateSessionByCookie();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const timing = computeSessionTiming(session);
  if (!timing.withinUploadWindow) {
    return NextResponse.json({ error: "Interview recording window has closed" }, { status: 410 });
  }

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const parsed = segmentSchema.safeParse(body);
  const mimeType = parsed.success ? parsed.data.mimeType : "video/webm";

  const maxRow = queryOne<{ max_seq: number | null }>(
    "SELECT MAX(seq) as max_seq FROM recording_segments WHERE session_id = ?",
    session.id
  );
  const seq = (maxRow?.max_seq ?? 0) + 1;
  const nowIso = new Date().toISOString();
  const segmentId = generateId("seg");

  // Mark any previously open segment as uploaded
  runSql(
    `UPDATE recording_segments
     SET status = 'UPLOADED', ended_at = COALESCE(ended_at, ?)
     WHERE session_id = ? AND status = 'RECORDING'`,
    nowIso,
    session.id
  );

  runSql(
    `INSERT INTO recording_segments
     (id, session_id, seq, mime_type, status, start_offset_ms, duration_ms, chunk_count, total_bytes, started_at, created_at)
     VALUES (?, ?, ?, ?, 'RECORDING', ?, 0, 0, 0, ?, ?)`,
    segmentId,
    session.id,
    seq,
    mimeType,
    timing.elapsedMs,
    nowIso,
    nowIso
  );

  return NextResponse.json({ segmentId, seq, startOffsetMs: timing.elapsedMs }, { status: 201 });
}
