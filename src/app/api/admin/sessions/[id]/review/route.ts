import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdmin, getClientIp, recordAuditLog } from "@/lib/auth";
import { queryOne, runSql } from "@/lib/db";

const reviewSchema = z.object({
  decision: z.enum(["PENDING", "PASS", "HOLD", "REJECT"]),
  notes: z.string().max(4000).default(""),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const exists = queryOne<{ id: string }>("SELECT id FROM interview_sessions WHERE id = ?", id);
  if (!exists) return NextResponse.json({ error: "Session not found" }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数错误" }, { status: 400 });
  }

  const now = new Date().toISOString();
  runSql(
    `UPDATE interview_sessions
     SET human_decision = ?, human_notes = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ?
     WHERE id = ?`,
    parsed.data.decision,
    parsed.data.notes,
    admin.email,
    now,
    now,
    id
  );

  recordAuditLog({
    actorType: "admin",
    actorId: admin.id,
    action: "session.reviewed",
    targetType: "interview_session",
    targetId: id,
    meta: { decision: parsed.data.decision },
    ipAddress: await getClientIp(),
  });

  return NextResponse.json({
    ok: true,
    decision: parsed.data.decision,
    notes: parsed.data.notes,
    reviewed_by: admin.email,
    reviewed_at: now,
  });
}
