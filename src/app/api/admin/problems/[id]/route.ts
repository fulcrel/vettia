import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdmin, getClientIp, recordAuditLog } from "@/lib/auth";
import { queryOne, runSql } from "@/lib/db";
import type { ProblemRecord } from "@/lib/types";

const updateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  summary: z.string().trim().max(400).default(""),
  description_md: z.string().min(10),
  hidden_rubric: z.string().max(12000).default(""),
  duration_minutes: z.number().int().min(10).max(180).default(60),
  is_active: z.boolean().default(true),
  checklist: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().trim().min(1).max(300),
        required: z.boolean().default(true),
      })
    )
    .default([]),
});

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const problem = queryOne<ProblemRecord>("SELECT * FROM problems WHERE id = ?", id);
  if (!problem) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return NextResponse.json({
    problem: {
      ...problem,
      is_active: problem.is_active === 1,
      checklist: JSON.parse(problem.checklist_json || "[]"),
    },
  });
}

export async function PUT(req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;
  const existing = queryOne<ProblemRecord>("SELECT * FROM problems WHERE id = ?", id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
  }

  const now = new Date().toISOString();
  runSql(
    `UPDATE problems
     SET title = ?, summary = ?, description_md = ?, hidden_rubric = ?, checklist_json = ?, duration_minutes = ?, is_active = ?, updated_at = ?
     WHERE id = ?`,
    parsed.data.title,
    parsed.data.summary,
    parsed.data.description_md,
    parsed.data.hidden_rubric,
    JSON.stringify(parsed.data.checklist),
    parsed.data.duration_minutes,
    parsed.data.is_active ? 1 : 0,
    now,
    id
  );

  recordAuditLog({
    actorType: "admin",
    actorId: admin.id,
    action: "problem.updated",
    targetType: "problem",
    targetId: id,
    meta: { title: parsed.data.title },
    ipAddress: await getClientIp(),
  });

  const updated = queryOne<ProblemRecord>("SELECT * FROM problems WHERE id = ?", id)!;
  return NextResponse.json({
    problem: {
      ...updated,
      is_active: updated.is_active === 1,
      checklist: JSON.parse(updated.checklist_json || "[]"),
    },
  });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  const used = queryOne<{ count: number }>(
    "SELECT COUNT(*) as count FROM interview_sessions WHERE problem_id = ?",
    id
  );
  if ((used?.count ?? 0) > 0) {
    runSql("UPDATE problems SET is_active = 0, updated_at = ? WHERE id = ?", new Date().toISOString(), id);
    return NextResponse.json({ ok: true, archived: true });
  }

  runSql("DELETE FROM problems WHERE id = ?", id);
  return NextResponse.json({ ok: true, deleted: true });
}
