import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createAdminSession,
  getClientIp,
  recordAuditLog,
  setAdminSessionCookie,
} from "@/lib/auth";
import { verifyPassword } from "@/lib/crypto";
import { queryOne } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { ensureSeeded } from "@/lib/seed";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: Request) {
  ensureSeeded();
  const ip = await getClientIp();
  const limit = checkRateLimit(`admin-login:${ip}`, 15, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${limit.retryAfterSeconds} 秒后再试` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "请输入有效的邮箱与密码" }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = queryOne<{
    id: string;
    email: string;
    name: string;
    password_hash: string;
    created_at: string;
  }>("SELECT * FROM admin_users WHERE email = ?", email);

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json({ error: "邮箱或密码错误" }, { status: 401 });
  }

  const session = createAdminSession(user.id);
  recordAuditLog({
    actorType: "admin",
    actorId: user.id,
    action: "admin.login",
    targetType: "admin_user",
    targetId: user.id,
    ipAddress: ip,
  });

  const res = NextResponse.json({
    ok: true,
    admin: { id: user.id, email: user.email, name: user.name, created_at: user.created_at },
  });
  setAdminSessionCookie(res, session.token, session.expiresAt);
  return res;
}
