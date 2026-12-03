import { NextResponse } from "next/server";
import { computeSessionTiming, getCandidateSessionByCookie } from "@/lib/auth";
import { getConfig } from "@/lib/config";
import { generateId, sha256Hex } from "@/lib/crypto";
import { inTransaction, queryOne, runSql } from "@/lib/db";
import { storage } from "@/lib/storage";

export async function POST(req: Request) {
  const session = await getCandidateSessionByCookie();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const timing = computeSessionTiming(session);
  if (!timing.withinUploadWindow) {
    return NextResponse.json({ error: "Recording upload window has closed" }, { status: 410 });
  }

  const segmentId = req.headers.get("x-segment-id") || "";
  const chunkIndexRaw = req.headers.get("x-chunk-index") || "";
  const chunkIndex = Number.parseInt(chunkIndexRaw, 10);
  if (!segmentId || !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex > 10000) {
    return NextResponse.json({ error: "Invalid segment or chunk headers" }, { status: 400 });
  }

  const segment = queryOne<{ id: string; session_id: string }>(
    "SELECT id, session_id FROM recording_segments WHERE id = ? AND session_id = ?",
    segmentId,
    session.id
  );
  if (!segment) {
    return NextResponse.json({ error: "Recording segment not found" }, { status: 404 });
  }

  const cfg = getConfig();
  const arrayBuf = await req.arrayBuffer();
  const data = Buffer.from(arrayBuf);
  if (data.byteLength === 0) {
    return NextResponse.json({ error: "Empty chunk payload" }, { status: 400 });
  }
  if (data.byteLength > cfg.maxChunkBytes) {
    return NextResponse.json({ error: "Chunk exceeds maximum allowed size" }, { status: 413 });
  }

  // Idempotent duplicate check
  const existing = queryOne<{ id: string; size_bytes: number }>(
    "SELECT id, size_bytes FROM recording_chunks WHERE segment_id = ? AND chunk_index = ?",
    segmentId,
    chunkIndex
  );
  if (existing) {
    return NextResponse.json({ ok: true, duplicate: true, sizeBytes: existing.size_bytes });
  }

  const sessionUsage = queryOne<{ total_bytes: number }>(
    "SELECT COALESCE(SUM(total_bytes), 0) as total_bytes FROM recording_segments WHERE session_id = ?",
    session.id
  );
  if ((sessionUsage?.total_bytes ?? 0) + data.byteLength > cfg.maxSessionRecordingBytes) {
    return NextResponse.json({ error: "Session recording quota exceeded" }, { status: 413 });
  }

  const hash = sha256Hex(data);
  const padded = String(chunkIndex).padStart(6, "0");
  const objectKey = `sessions/${session.id}/chunks/${segmentId}/${padded}.chunk`;
  await storage.putBuffer(objectKey, data);

  const nowIso = new Date().toISOString();
  inTransaction(() => {
    runSql(
      `INSERT OR IGNORE INTO recording_chunks
       (id, segment_id, session_id, chunk_index, object_key, size_bytes, sha256, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      generateId("chk"),
      segmentId,
      session.id,
      chunkIndex,
      objectKey,
      data.byteLength,
      hash,
      nowIso
    );
    runSql(
      `UPDATE recording_segments
       SET chunk_count = (SELECT COUNT(*) FROM recording_chunks WHERE segment_id = ?),
           total_bytes = (SELECT COALESCE(SUM(size_bytes), 0) FROM recording_chunks WHERE segment_id = ?),
           ended_at = ?
       WHERE id = ?`,
      segmentId,
      segmentId,
      nowIso,
      segmentId
    );
  });

  return NextResponse.json({
    ok: true,
    chunkIndex,
    sizeBytes: data.byteLength,
    elapsedMs: timing.elapsedMs,
  });
}
