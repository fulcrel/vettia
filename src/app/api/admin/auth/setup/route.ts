import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAdminSession,
  getClientIp,
  hasAnyAdminUser,
  recordAuditLog,
  setAdminSessionCookie,
} from "@/lib/auth";
import { generateId, hashPassword } from "@/lib/crypto";
import { runSql } from "@/lib/db";

const setupSchema = z.object({
  email: z.string().email("请输入有效邮箱"),
  name: z.string().trim().min(1, "请输入管理员名称").max(60),
  password: z.string().min(8, "密码至少需要 8 位字符").max(128),
});

export async function POST(req: Request) {
  if (hasAnyAdminUser()) {
    return NextResponse.json({ error: "管理员账号已初始化，请直接登录" }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = setupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
  }

  const now = new Date().toISOString();
  const id = generateId("adm");
  const email = parsed.data.email.trim().toLowerCase();
  const ip = await getClientIp();

  runSql(
    `INSERT INTO admin_users (id, email, name, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    id,
    email,
    parsed.data.name,
    hashPassword(parsed.data.password),
    now
  );

  const session = createAdminSession(id);
  recordAuditLog({
    actorType: "admin",
    actorId: id,
    action: "admin.setup",
    targetType: "admin_user",
    targetId: id,
    meta: { email },
    ipAddress: ip,
  });

  const res = NextResponse.json({
    ok: true,
    admin: { id, email, name: parsed.data.name, created_at: now },
  });
  setAdminSessionCookie(res, session.token, session.expiresAt);
  return res;
}
