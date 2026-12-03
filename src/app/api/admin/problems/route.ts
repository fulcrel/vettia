import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdmin, getClientIp, recordAuditLog } from "@/lib/auth";
import { generateId } from "@/lib/crypto";
import { queryAll, queryOne, runSql } from "@/lib/db";
import { ensureSeeded } from "@/lib/seed";
import type { ProblemRecord } from "@/lib/types";

const problemSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Slug 仅允许小写字母、数字与连字符"),
  title: z.string().trim().min(2).max(160),
  summary: z.string().trim().max(400).default(""),
  description_md: z.string().min(10, "题面内容过短"),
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

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  ensureSeeded();

  const rows = queryAll<ProblemRecord & { session_count: number }>(
    `SELECT p.*,
            (SELECT COUNT(*) FROM interview_sessions s WHERE s.problem_id = p.id) as session_count
     FROM problems p
     ORDER BY p.is_active DESC, p.updated_at DESC`
  );

  return NextResponse.json({
    problems: rows.map((r) => ({
      ...r,
      is_active: r.is_active === 1,
      checklist: JSON.parse(r.checklist_json || "[]"),
    })),
  });
}

export async function POST(req: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  ensureSeeded();

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = problemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
  }

  const exists = queryOne<{ id: string }>("SELECT id FROM problems WHERE slug = ?", parsed.data.slug);
  if (exists) {
    return NextResponse.json({ error: "该 Slug 已存在，请更换标识" }, { status: 409 });
  }

  const id = generateId("prob");
  const now = new Date().toISOString();
  runSql(
    `INSERT INTO problems (id, slug, title, summary, description_md, hidden_rubric, checklist_json, duration_minutes, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    parsed.data.slug,
    parsed.data.title,
    parsed.data.summary,
    parsed.data.description_md,
    parsed.data.hidden_rubric,
    JSON.stringify(parsed.data.checklist),
    parsed.data.duration_minutes,
    parsed.data.is_active ? 1 : 0,
    now,
    now
  );

  recordAuditLog({
    actorType: "admin",
    actorId: admin.id,
    action: "problem.created",
    targetType: "problem",
    targetId: id,
    meta: { slug: parsed.data.slug, title: parsed.data.title },
    ipAddress: await getClientIp(),
  });

  const created = queryOne<ProblemRecord>("SELECT * FROM problems WHERE id = ?", id)!;
  return NextResponse.json(
    {
      problem: {
        ...created,
        is_active: created.is_active === 1,
        checklist: JSON.parse(created.checklist_json),
      },
    },
    { status: 201 }
  );
}
