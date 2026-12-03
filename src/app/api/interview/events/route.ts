import { NextResponse } from "next/server";
import { z } from "zod";
import { computeSessionTiming, getCandidateSessionByCookie } from "@/lib/auth";
import { generateId } from "@/lib/crypto";
import { runSql } from "@/lib/db";

const eventSchema = z.object({
  eventType: z.enum([
    "screen_share_interrupted",
    "screen_share_resumed",
    "demo_started",
    "checklist_updated",
  ]),
  payload: z.record(z.unknown()).optional(),
});

export async function POST(req: Request) {
  const session = await getCandidateSessionByCookie();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const timing = computeSessionTiming(session);
  if (!timing.withinUploadWindow) {
    return NextResponse.json({ error: "Interview window closed" }, { status: 410 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = eventSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Unsupported event type" }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  runSql(
    `INSERT INTO behavior_events (id, session_id, event_type, offset_ms, payload_json, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    generateId("evt"),
    session.id,
    parsed.data.eventType,
    timing.elapsedMs,
    JSON.stringify(parsed.data.payload ?? {}),
    nowIso
  );

  return NextResponse.json({ ok: true, offsetMs: timing.elapsedMs });
}
