import { NextResponse } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { storage } from "@/lib/storage";
import type { SubmissionRecord } from "@/lib/types";
import { readFileFromZipBuffer } from "@/lib/zip";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; submissionId: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id, submissionId } = await context.params;
  const submission = queryOne<SubmissionRecord>(
    "SELECT * FROM submissions WHERE id = ? AND session_id = ?",
    submissionId,
    id
  );
  if (!submission) return NextResponse.json({ error: "Submission not found" }, { status: 404 });

  if (!(await storage.exists(submission.archive_key))) {
    return NextResponse.json({ error: "Archive has been purged or missing" }, { status: 404 });
  }

  const url = new URL(req.url);
  const zipBuf = await storage.getBuffer(submission.archive_key);

  if (url.searchParams.get("download") === "1") {
    const safeFilename = submission.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    return new NextResponse(new Uint8Array(zipBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  }

  const targetPath = url.searchParams.get("path") || "";
  if (!targetPath) {
    return NextResponse.json({ error: "Missing file path query param" }, { status: 400 });
  }

  const file = readFileFromZipBuffer(zipBuf, targetPath);
  if (!file) {
    return NextResponse.json({ error: "File not found inside archive" }, { status: 404 });
  }

  return NextResponse.json({ path: targetPath, ...file });
}
