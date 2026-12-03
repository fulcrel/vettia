import { NextResponse } from "next/server";
import { getAuthenticatedAdmin } from "@/lib/auth";
import { getConfig } from "@/lib/config";
import { queryAll, queryOne } from "@/lib/db";
import { getStoredLlmConfig, isLlmReady } from "@/lib/llm";
import { ensureSeeded } from "@/lib/seed";

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  ensureSeeded();

  const statusCounts = queryAll<{ status: string; count: number }>(
    "SELECT status, COUNT(*) as count FROM interview_sessions GROUP BY status"
  );
  const decisionCounts = queryAll<{ human_decision: string; count: number }>(
    "SELECT human_decision, COUNT(*) as count FROM interview_sessions GROUP BY human_decision"
  );
  const problemCount = queryOne<{ total: number; active: number }>(
    "SELECT COUNT(*) as total, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active FROM problems"
  );
  const mediaStats = queryOne<{
    segment_count: number;
    total_bytes: number;
    active_sessions_with_media: number;
  }>(
    `SELECT COUNT(*) as segment_count,
            COALESCE(SUM(total_bytes), 0) as total_bytes,
            COUNT(DISTINCT session_id) as active_sessions_with_media
     FROM recording_segments
     WHERE status != 'DELETED'`
  );
  const submissionStats = queryOne<{ count: number; total_bytes: number }>(
    "SELECT COUNT(*) as count, COALESCE(SUM(size_bytes), 0) as total_bytes FROM submissions"
  );
  const recentAudits = queryAll<{
    id: string;
    actor_type: string;
    actor_id: string;
    action: string;
    target_type: string;
    target_id: string;
    meta_json: string;
    created_at: string;
  }>("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 30");

  const cfg = getConfig();
  const llmCfg = getStoredLlmConfig();
  return NextResponse.json({
    admin,
    stats: {
      statusCounts,
      decisionCounts,
      problems: { total: problemCount?.total ?? 0, active: problemCount?.active ?? 0 },
      media: {
        segmentCount: mediaStats?.segment_count ?? 0,
        recordingBytes: mediaStats?.total_bytes ?? 0,
        submissionCount: submissionStats?.count ?? 0,
        submissionBytes: submissionStats?.total_bytes ?? 0,
        activeSessionsWithMedia: mediaStats?.active_sessions_with_media ?? 0,
      },
    },
    system: {
      aiConfigured: isLlmReady(llmCfg),
      evalModel: llmCfg.model,
      providerPreset: llmCfg.presetId,
      visionEnabled: llmCfg.enableVisionAnalysis,
      defaultRetentionDays: cfg.defaultRetentionDays,
      storageMode: "local-disk",
      databaseMode: "sqlite-wal",
    },
    recentAudits,
  });
}
