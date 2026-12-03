import { NextResponse } from "next/server";
import { getAuthenticatedAdmin, getClientIp, recordAuditLog } from "@/lib/auth";
import { queryOne } from "@/lib/db";
import { enqueueSessionProcessing, triggerInProcessWorkerDrain } from "@/lib/processor";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const exists = queryOne<{ id: string }>("SELECT id FROM interview_sessions WHERE id = ?", id);
  if (!exists) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  const jobId = enqueueSessionProcessing(id);
  triggerInProcessWorkerDrain();

  recordAuditLog({
    actorType: "admin",
    actorId: admin.id,
    action: "session.re_evaluate_triggered",
    targetType: "interview_session",
    targetId: id,
    meta: { job_id: jobId },
    ipAddress: await getClientIp(),
  });

  return NextResponse.json({ ok: true, jobId });
}
