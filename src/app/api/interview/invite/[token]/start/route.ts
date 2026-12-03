import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computeSessionTiming,
  getClientIp,
  setCandidateSessionCookie,
} from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { DomainError, redeemInviteAndStartSession, toCandidateProblemView } from "@/lib/sessions";
import type { ProblemSnapshot } from "@/lib/types";

const startSchema = z.object({
  consentAccepted: z.boolean(),
  hasMicrophone: z.boolean().default(false),
});

export async function POST(req: Request, context: { params: Promise<{ token: string }> }) {
  const ip = await getClientIp();
  const limit = checkRateLimit(`invite-start:${ip}`, 20, 60_000);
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

  const parsed = startSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数错误" }, { status: 400 });
  }

  const { token } = await context.params;
  try {
    const started = redeemInviteAndStartSession({
      inviteToken: token,
      consentAccepted: parsed.data.consentAccepted,
      hasMicrophone: parsed.data.hasMicrophone,
      ipAddress: ip,
    });

    const snapshot = JSON.parse(started.session.problem_snapshot_json) as ProblemSnapshot;
    const timing = computeSessionTiming(started.session);
    const res = NextResponse.json({
      ok: true,
      session: {
        id: started.session.id,
        candidateName: started.session.candidate_name,
        candidateRole: started.session.candidate_role,
        status: started.session.status,
        durationMinutes: started.session.duration_minutes,
        startedAt: started.session.started_at,
        deadlineAt: started.session.deadline_at,
        hasMicrophone: started.session.has_microphone === 1,
      },
      problem: toCandidateProblemView(snapshot),
      timing,
    });
    setCandidateSessionCookie(res, started.cookieToken, started.cookieExpiresAt);
    return res;
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    throw err;
  }
}
