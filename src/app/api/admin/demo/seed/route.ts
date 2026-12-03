import { NextResponse } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/auth";
import { seedDemoSessions } from "@/lib/demo-seed";

export async function POST() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await seedDemoSessions();
  return NextResponse.json(result);
}
