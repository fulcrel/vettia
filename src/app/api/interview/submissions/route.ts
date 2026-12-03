import { NextResponse } from "next/server";
import { computeSessionTiming, getCandidateSessionByCookie } from "@/lib/auth";
import { getConfig } from "@/lib/config";
import { generateId } from "@/lib/crypto";
import { inTransaction, runSql } from "@/lib/db";
import { storage } from "@/lib/storage";
import { inspectCodeZipBuffer } from "@/lib/zip";

export async function POST(req: Request) {
  const session = await getCandidateSessionByCookie();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const timing = computeSessionTiming(session);
  if (!timing.withinUploadWindow) {
    return NextResponse.json({ error: "代码上传窗口已关闭" }, { status: 410 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "请通过 multipart/form-data 上传 Zip 文件" }, { status: 400 });
  }

  const file = formData.get("file");
  const candidateNotes = String(formData.get("notes") || "").slice(0, 4000);
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "未检测到代码压缩包文件" }, { status: 400 });
  }

  const cfg = getConfig();
  if (file.size === 0) {
    return NextResponse.json({ error: "上传文件为空" }, { status: 400 });
  }
  if (file.size > cfg.maxCodeZipBytes) {
    return NextResponse.json(
      { error: `压缩包体积不能超过 ${Math.round(cfg.maxCodeZipBytes / (1024 * 1024))} MB` },
      { status: 413 }
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  let inspected;
  try {
    inspected = inspectCodeZipBuffer(buf);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Zip 文件损坏或包含不安全路径" },
      { status: 400 }
    );
  }

  const submissionId = generateId("sub");
  const archiveKey = `sessions/${session.id}/submissions/${submissionId}.zip`;
  await storage.putBuffer(archiveKey, buf);

  const nowIso = new Date().toISOString();
  const safeFilename = (file.name || "submission.zip").slice(0, 120);

  inTransaction(() => {
    runSql(
      `INSERT INTO submissions
       (id, session_id, filename, archive_key, size_bytes, file_count, file_manifest_json, candidate_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      submissionId,
      session.id,
      safeFilename,
      archiveKey,
      buf.byteLength,
      inspected.files.length,
      JSON.stringify(inspected.files),
      candidateNotes,
      nowIso
    );
    runSql(
      `INSERT INTO behavior_events (id, session_id, event_type, offset_ms, payload_json, occurred_at)
       VALUES (?, ?, 'code_uploaded', ?, ?, ?)`,
      generateId("evt"),
      session.id,
      timing.elapsedMs,
      JSON.stringify({ filename: safeFilename, file_count: inspected.files.length, size_bytes: buf.byteLength }),
      nowIso
    );
  });

  return NextResponse.json(
    {
      ok: true,
      submission: {
        id: submissionId,
        filename: safeFilename,
        sizeBytes: buf.byteLength,
        fileCount: inspected.files.length,
        skippedCount: inspected.skippedCount,
        createdAt: nowIso,
      },
    },
    { status: 201 }
  );
}
