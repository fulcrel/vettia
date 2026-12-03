import { NextResponse } from "next/server";
import { getAuthenticatedAdmin, hasAnyAdminUser } from "@/lib/auth";

export async function GET() {
  const initialized = hasAnyAdminUser();
  const admin = initialized ? await getAuthenticatedAdmin() : null;
  return NextResponse.json({ initialized, authenticated: Boolean(admin), admin });
}
