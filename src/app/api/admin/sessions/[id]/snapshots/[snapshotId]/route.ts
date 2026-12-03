import { NextResponse } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { storage } from "@/lib/storage";
import type { RecordingSnapshotRecord } from "@/lib/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; snapshotId: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, snapshotId } = await context.params;
  const snap = queryOne<RecordingSnapshotRecord>(
    "SELECT * FROM recording_snapshots WHERE id = ? AND session_id = ?",
    snapshotId,
    id
  );
  if (!snap || !(await storage.exists(snap.object_key))) {
    return NextResponse.json({ error: "Snapshot not found" }, { status: 404 });
  }

  const buf = await storage.getBuffer(snap.object_key);
  return new NextResponse(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(buf.byteLength),
      "Cache-Control": "private, max-age=300",
    },
  });
}
