import { NextResponse } from "next/server";
import { getAuthenticatedAdmin, getClientIp } from "@/lib/auth";
import { DomainError, purgeSessionMedia } from "@/lib/sessions";

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await context.params;

  try {
    const res = await purgeSessionMedia({
      sessionId: id,
      adminId: admin.id,
      ipAddress: await getClientIp(),
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
