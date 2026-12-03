import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, clearAdminSessionCookie } from "@/lib/auth";
import { sha256Hex } from "@/lib/crypto";
import { runSql } from "@/lib/db";

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (token) {
    runSql("DELETE FROM admin_sessions WHERE token_hash = ?", sha256Hex(token));
  }
  const res = NextResponse.json({ ok: true });
  clearAdminSessionCookie(res);
  return res;
}
