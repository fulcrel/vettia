import { NextResponse } from "next/server";
import { getAuthenticatedAdmin, getClientIp } from "@/lib/auth";
import { cleanupExpiredMedia } from "@/lib/sessions";

export async function POST() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await cleanupExpiredMedia(admin.id, await getClientIp());
  return NextResponse.json({ ok: true, ...result });
}
