import { NextResponse } from "next/server";
import { CANDIDATE_COOKIE_NAME, getCandidateSessionByCookie, getClientIp } from "@/lib/auth";
import { getConfig } from "@/lib/config";
import { finishCandidateSession } from "@/lib/sessions";

export async function POST(req: Request) {
  const session = await getCandidateSessionByCookie();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let reason = "candidate_finished_early";
  try {
    const body = (await req.json()) as { reason?: string };
    if (body?.reason) reason = String(body.reason).slice(0, 80);
  } catch {
    // optional body
  }

  const result = finishCandidateSession({
    sessionId: session.id,
    reason,
    ipAddress: await getClientIp(),
  });

  const cfg = getConfig();
  const res = NextResponse.json({
    ok: true,
    status: result.session.status,
    submittedAt: result.session.submitted_at,
  });
  res.cookies.set(CANDIDATE_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: cfg.cookieSecure,
    path: "/",
    maxAge: 0,
  });
  return res;
}
