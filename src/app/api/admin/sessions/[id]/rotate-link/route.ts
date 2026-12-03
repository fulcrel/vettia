import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdmin, getClientIp } from "@/lib/auth";
import { DomainError, rotateSessionInviteLink } from "@/lib/sessions";

const schema = z.object({
  expiresInHours: z.number().min(1).max(24 * 30).default(72),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数错误" }, { status: 400 });
  }

  try {
    const rotated = rotateSessionInviteLink({
      sessionId: id,
      expiresInHours: parsed.data.expiresInHours,
      adminId: admin.id,
      ipAddress: await getClientIp(),
      baseUrl: new URL(req.url).origin,
    });
    return NextResponse.json(rotated);
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
  }
}
