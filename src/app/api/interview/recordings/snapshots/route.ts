import { NextResponse } from "next/server";
import { computeSessionTiming, getCandidateSessionByCookie } from "@/lib/auth";
import { generateId } from "@/lib/crypto";
import { queryOne, runSql } from "@/lib/db";
import { storage } from "@/lib/storage";

const MAX_SNAPSHOT_BYTES = 1_500_000;
const MAX_SNAPSHOTS_PER_SESSION = 240;

export async function POST(req: Request) {
  const session = await getCandidateSessionByCookie();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const timing = computeSessionTiming(session);
  if (!timing.withinUploadWindow) {
    return NextResponse.json({ error: "Snapshot upload window has closed" }, { status: 410 });
  }

  const countRow = queryOne<{ count: number }>(
    "SELECT COUNT(*) as count FROM recording_snapshots WHERE session_id = ?",
    session.id
  );
  if ((countRow?.count ?? 0) >= MAX_SNAPSHOTS_PER_SESSION) {
    return NextResponse.json({ ok: true, skipped: "quota_reached" });
  }

  const width = Number.parseInt(req.headers.get("x-snapshot-width") || "0", 10) || 0;
  const height = Number.parseInt(req.headers.get("x-snapshot-height") || "0", 10) || 0;

  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_SNAPSHOT_BYTES) {
    return NextResponse.json({ error: "Invalid snapshot payload size" }, { status: 400 });
  }

  const id = generateId("snap");
  const objectKey = `sessions/${session.id}/snapshots/${id}.jpg`;
  await storage.putBuffer(objectKey, buf);

  const nowIso = new Date().toISOString();
  runSql(
    `INSERT INTO recording_snapshots
     (id, session_id, offset_ms, object_key, size_bytes, width, height, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    session.id,
    timing.elapsedMs,
    objectKey,
    buf.byteLength,
    width,
    height,
    nowIso
  );

  return NextResponse.json({ ok: true, snapshotId: id, offsetMs: timing.elapsedMs }, { status: 201 });
}
