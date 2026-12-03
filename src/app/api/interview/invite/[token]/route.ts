import { NextResponse } from "next/server";
import { computeSessionTiming, getCandidateSessionByCookie, getClientIp } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { inspectInviteLink } from "@/lib/sessions";
import type { ProblemSnapshot } from "@/lib/types";

export async function GET(_req: Request, context: { params: Promise<{ token: string }> }) {
  const ip = await getClientIp();
  const limit = checkRateLimit(`invite-inspect:${ip}`, 40, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${limit.retryAfterSeconds} 秒后再试` },
      { status: 429 }
    );
  }

  const { token } = await context.params;
  const inspected = inspectInviteLink(token);

  // If the current browser already holds the bound HttpOnly session cookie for this exact interview,
  // seamlessly allow resuming the active coding session even after invite redemption.
  const cookieSession = await getCandidateSessionByCookie();
  if (
    inspected.session &&
    cookieSession &&
    cookieSession.id === inspected.session.id &&
    cookieSession.status === "CODING"
  ) {
    const timing = computeSessionTiming(cookieSession);
    if (timing.withinUploadWindow) {
      return NextResponse.json({
        state: "RESUME_ACTIVE",
        candidateName: cookieSession.candidate_name,
        durationMinutes: cookieSession.duration_minutes,
        timing,
      });
    }
  }

  if (inspected.state === "NOT_FOUND") {
    return NextResponse.json({ state: "NOT_FOUND", error: "面试链接无效，请核对链接或联系招聘方" }, { status: 404 });
  }
  if (inspected.state === "EXPIRED") {
    return NextResponse.json({ state: "EXPIRED", error: "该面试链接已超过有效期，请联系面试官重新签发" }, { status: 410 });
  }
  if (inspected.state === "ABORTED") {
    return NextResponse.json({ state: "ABORTED", error: "该面试链接已被作废，请联系面试官确认" }, { status: 410 });
  }
  if (inspected.state === "REDEEMED") {
    return NextResponse.json(
      {
        state: "REDEEMED",
        error: "此一次性面试链接已被使用。如果你在原浏览器意外关闭了页面，请联系面试官重新签发恢复链接。",
      },
      { status: 410 }
    );
  }

  const session = inspected.session!;
  const snapshot = JSON.parse(session.problem_snapshot_json) as ProblemSnapshot;

  // Notice: Never leak problem description before the candidate accepts consent, authorizes recording, and starts!
  return NextResponse.json({
    state: "READY",
    candidateName: session.candidate_name,
    candidateRole: session.candidate_role,
    problemTitlePreview: snapshot.title,
    durationMinutes: session.duration_minutes,
    inviteExpiresAt: session.invite_expires_at,
    resumingAfterRotation: Boolean(session.started_at),
  });
}
