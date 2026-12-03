import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { storage } from "@/lib/storage";
import type { RecordingSegmentRecord } from "@/lib/types";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; segmentId: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, segmentId } = await context.params;
  const segment = queryOne<RecordingSegmentRecord>(
    "SELECT * FROM recording_segments WHERE id = ? AND session_id = ?",
    segmentId,
    id
  );
  if (!segment || !segment.merged_key || segment.status === "DELETED") {
    return NextResponse.json({ error: "Recording segment not available" }, { status: 404 });
  }

  const stat = await storage.stat(segment.merged_key);
  if (!stat) {
    return NextResponse.json({ error: "Media file missing on storage" }, { status: 404 });
  }

  const fileSize = stat.size;
  const contentType = segment.mime_type.split(";")[0] || "video/webm";
  const rangeHeader = req.headers.get("range");

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!match) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), fileSize - 1) : fileSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const chunkSize = end - start + 1;
    const nodeStream = storage.createReadStream(segment.merged_key, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    return new NextResponse(webStream, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const nodeStream = storage.createReadStream(segment.merged_key);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream;
  return new NextResponse(webStream, {
    status: 200,
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Length": String(fileSize),
      "Content-Type": contentType,
      "Cache-Control": "private, no-store",
    },
  });
}
