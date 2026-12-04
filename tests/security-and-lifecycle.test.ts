import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computeSessionTiming } from "@/lib/auth";
import { generateId, hashPassword, sha256Hex, verifyPassword } from "@/lib/crypto";
import { closeDbForTests, queryAll, queryOne, runSql } from "@/lib/db";
import { evaluateRubricVerdict } from "@/lib/dimensions";
import { extractJsonFromLlmText, getStoredLlmConfig, isLlmReady, saveStoredLlmConfig } from "@/lib/llm";
import { computeDataIntegrity, isNoiseConfigFile, runPendingJobsOnce } from "@/lib/processor";
import { checkRateLimit, resetRateLimitsForTests } from "@/lib/rate-limit";
import { ensureSeeded } from "@/lib/seed";
import {
  createInterviewSession,
  DomainError,
  finishCandidateSession,
  inspectInviteLink,
  purgeSessionMedia,
  redeemInviteAndStartSession,
  rotateSessionInviteLink,
  toCandidateProblemView,
} from "@/lib/sessions";
import { storage } from "@/lib/storage";
import { inspectCodeZipBuffer, readFileFromZipBuffer } from "@/lib/zip";

describe("AI Interview Core Security & Lifecycle", () => {
  let tmpDataDir: string;

  beforeEach(() => {
    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ai-interview-test-"));
    process.env.DATA_DIR = tmpDataDir;
    process.env.OPENAI_API_KEY = "";
    closeDbForTests();
    resetRateLimitsForTests();
    ensureSeeded();
  });

  afterEach(() => {
    closeDbForTests();
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
  });

  it("seeds 5 open-ended AI-resistant project problems on fresh database", () => {
    const problems = queryAll<{ id: string; slug: string; hidden_rubric: string }>(
      "SELECT id, slug, hidden_rubric FROM problems"
    );
    expect(problems.length).toBe(5);
    const slugs = new Set(problems.map((p) => p.slug));
    expect(slugs.has("team-decision-hub")).toBe(true);
    expect(slugs.has("personal-finance-clarity")).toBe(true);
    expect(slugs.has("smart-schedule-tool")).toBe(true);
    expect(slugs.has("dev-troubleshoot-companion")).toBe(true);
    expect(slugs.has("knowledge-capture-retrieval")).toBe(true);
    for (const p of problems) {
      expect(p.hidden_rubric).toContain("40/40/20");
    }
  });

  it("enforces one-time invite redemption, hash-only storage, and prevents second redemption", () => {
    const prob = queryOne<{ id: string }>("SELECT id FROM problems LIMIT 1")!;
    const created = createInterviewSession({
      problemId: prob.id,
      candidateName: "Alice",
      candidateRole: "Fullstack Engineer",
      expiresInHours: 48,
      adminId: "adm_test",
    });

    // Verify plaintext token is never stored in DB
    const dbRow = queryOne<{ invite_token_hash: string }>(
      "SELECT invite_token_hash FROM interview_sessions WHERE id = ?",
      created.session.id
    )!;
    expect(dbRow.invite_token_hash).toBe(sha256Hex(created.inviteToken));
    expect(dbRow.invite_token_hash).not.toBe(created.inviteToken);

    // Inspect before starting
    expect(inspectInviteLink(created.inviteToken).state).toBe("READY");

    // Redeem once succeeds
    const started = redeemInviteAndStartSession({
      inviteToken: created.inviteToken,
      consentAccepted: true,
      hasMicrophone: true,
    });
    expect(started.session.status).toBe("CODING");
    expect(started.cookieToken.length).toBeGreaterThanOrEqual(32);

    // Second redemption from another device must fail with 410
    expect(inspectInviteLink(created.inviteToken).state).toBe("REDEEMED");
    expect(() =>
      redeemInviteAndStartSession({
        inviteToken: created.inviteToken,
        consentAccepted: true,
        hasMicrophone: false,
      })
    ).toThrowError(DomainError);

    try {
      redeemInviteAndStartSession({
        inviteToken: created.inviteToken,
        consentAccepted: true,
        hasMicrophone: false,
      });
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).status).toBe(410);
      expect((err as DomainError).code).toBe("INVITE_ALREADY_USED");
    }
  });

  it("rejects expired invite links and allows admin link rotation", () => {
    const prob = queryOne<{ id: string }>("SELECT id FROM problems LIMIT 1")!;
    const created = createInterviewSession({
      problemId: prob.id,
      candidateName: "Bob",
      expiresInHours: 24,
      adminId: "adm_test",
    });

    // Force expire in DB
    runSql(
      "UPDATE interview_sessions SET invite_expires_at = ? WHERE id = ?",
      new Date(Date.now() - 60_000).toISOString(),
      created.session.id
    );

    expect(inspectInviteLink(created.inviteToken).state).toBe("EXPIRED");
    expect(() =>
      redeemInviteAndStartSession({
        inviteToken: created.inviteToken,
        consentAccepted: true,
        hasMicrophone: false,
      })
    ).toThrowError(/expired/i);

    // Rotate link -> old link becomes NOT_FOUND, new link works
    const rotated = rotateSessionInviteLink({
      sessionId: created.session.id,
      expiresInHours: 24,
      adminId: "adm_test",
    });
    expect(inspectInviteLink(created.inviteToken).state).toBe("NOT_FOUND");
    expect(inspectInviteLink(rotated.inviteToken).state).toBe("READY");

    const started = redeemInviteAndStartSession({
      inviteToken: rotated.inviteToken,
      consentAccepted: true,
      hasMicrophone: true,
    });
    expect(started.session.status).toBe("CODING");
  });

  it("blocks coding uploads after deadline plus grace period", () => {
    const prob = queryOne<{ id: string }>("SELECT id FROM problems LIMIT 1")!;
    const created = createInterviewSession({
      problemId: prob.id,
      candidateName: "Charlie",
      expiresInHours: 24,
      adminId: "adm_test",
    });
    const started = redeemInviteAndStartSession({
      inviteToken: created.inviteToken,
      consentAccepted: true,
      hasMicrophone: false,
    });

    expect(computeSessionTiming(started.session).withinUploadWindow).toBe(true);

    // Simulate deadline elapsed beyond 3m grace window
    const expiredSession = {
      ...started.session,
      deadline_at: new Date(Date.now() - 240_000).toISOString(),
    };
    const timing = computeSessionTiming(expiredSession);
    expect(timing.withinUploadWindow).toBe(false);
    expect(timing.expiredCodingWindow).toBe(true);
  });

  it("defends against zip slip traversal and filters ignored dependency directories", () => {
    // Malicious path traversal archive
    const maliciousZip = zipSync({
      "../../etc/passwd": new TextEncoder().encode("root:x:0:0"),
    });
    expect(() => inspectCodeZipBuffer(maliciousZip)).toThrowError(/Unsafe path/i);

    // Valid archive with node_modules & .git that must be ignored
    const cleanZip = zipSync({
      "app/README.md": new TextEncoder().encode("# Demo Project\nRun `pnpm start`"),
      "app/src/index.ts": new TextEncoder().encode("export const ok = true;\n"),
      "app/node_modules/pkg/index.js": new TextEncoder().encode("module.exports = {};"),
      "app/.git/config": new TextEncoder().encode("[core]"),
    });
    const inspected = inspectCodeZipBuffer(cleanZip);
    expect(inspected.files.map((f) => f.path)).toEqual(["app/README.md", "app/src/index.ts"]);
    expect(inspected.skippedCount).toBe(2);

    const read = readFileFromZipBuffer(cleanZip, "app/src/index.ts");
    expect(read?.content).toContain("export const ok = true;");
    expect(readFileFromZipBuffer(cleanZip, "../../etc/passwd")).toBeNull();
  });

  it("merges recording chunks via ffmpeg, generates evaluation report, and purges media cleanly", async () => {
    const prob = queryOne<{ id: string }>("SELECT id FROM problems LIMIT 1")!;
    const created = createInterviewSession({
      problemId: prob.id,
      candidateName: "Dana",
      expiresInHours: 24,
      adminId: "adm_test",
    });
    const started = redeemInviteAndStartSession({
      inviteToken: created.inviteToken,
      consentAccepted: true,
      hasMicrophone: true,
    });

    // Generate a real tiny 1-second WebM video using ffmpeg and split into 2 binary chunks
    const sampleWebmPath = path.join(tmpDataDir, "sample.webm");
    execFileSync("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      "color=c=blue:s=320x180:d=1",
      "-c:v",
      "libvpx",
      sampleWebmPath,
    ], { stdio: "ignore" });
    const fullWebm = fs.readFileSync(sampleWebmPath);
    const mid = Math.floor(fullWebm.byteLength / 2);
    const chunk0 = fullWebm.subarray(0, mid);
    const chunk1 = fullWebm.subarray(mid);

    const segId = generateId("seg");
    const nowIso = new Date().toISOString();
    runSql(
      `INSERT INTO recording_segments
       (id, session_id, seq, mime_type, status, start_offset_ms, duration_ms, chunk_count, total_bytes, started_at, created_at)
       VALUES (?, ?, 1, 'video/webm', 'RECORDING', 0, 0, 2, ?, ?, ?)`,
      segId,
      started.session.id,
      fullWebm.byteLength,
      nowIso,
      nowIso
    );

    const k0 = `sessions/${started.session.id}/chunks/${segId}/000000.chunk`;
    const k1 = `sessions/${started.session.id}/chunks/${segId}/000001.chunk`;
    await storage.putBuffer(k0, chunk0);
    await storage.putBuffer(k1, chunk1);

    runSql(
      `INSERT INTO recording_chunks (id, segment_id, session_id, chunk_index, object_key, size_bytes, sha256, created_at)
       VALUES (?, ?, ?, 0, ?, ?, ?, ?)`,
      generateId("chk"),
      segId,
      started.session.id,
      k0,
      chunk0.byteLength,
      sha256Hex(chunk0),
      nowIso
    );
    runSql(
      `INSERT INTO recording_chunks (id, segment_id, session_id, chunk_index, object_key, size_bytes, sha256, created_at)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?)`,
      generateId("chk"),
      segId,
      started.session.id,
      k1,
      chunk1.byteLength,
      sha256Hex(chunk1),
      nowIso
    );

    // Also attach a valid code submission so complete-evidence path yields READY
    const zipBytes = zipSync({ "README.md": new TextEncoder().encode("# Dana App") });
    const subKey = `sessions/${started.session.id}/submissions/dana.zip`;
    await storage.putBuffer(subKey, zipBytes);
    runSql(
      `INSERT INTO submissions (id, session_id, filename, archive_key, size_bytes, file_count, file_manifest_json, candidate_notes, created_at)
       VALUES (?, ?, 'dana.zip', ?, ?, 1, ?, '', ?)`,
      generateId("sub"),
      started.session.id,
      subKey,
      zipBytes.byteLength,
      JSON.stringify([{ path: "README.md", size: 10, isText: true, language: "md" }]),
      nowIso
    );

    // Finish session & run worker synchronously
    finishCandidateSession({
      sessionId: started.session.id,
      reason: "candidate_finished_early",
      triggerWorker: false,
    });
    const jobsProcessed = await runPendingJobsOnce();
    expect(jobsProcessed).toBe(1);

    const segAfter = queryOne<{ status: string; merged_key: string; duration_ms: number }>(
      "SELECT status, merged_key, duration_ms FROM recording_segments WHERE id = ?",
      segId
    )!;
    expect(segAfter.status).toBe("READY");
    expect(segAfter.merged_key).toContain("segment_1.webm");
    expect(segAfter.duration_ms).toBeGreaterThan(0);
    expect(await storage.exists(segAfter.merged_key)).toBe(true);

    const report = queryOne<{ status: string; data_integrity_json: string }>(
      "SELECT status, data_integrity_json FROM evaluation_reports WHERE session_id = ?",
      started.session.id
    )!;
    expect(report.status).toBe("READY");
    expect(JSON.parse(report.data_integrity_json).confidence).toBe("HIGH");

    // Purge media and confirm files removed from disk
    const purged = await purgeSessionMedia({ sessionId: started.session.id, adminId: "adm_test" });
    expect(purged.deletedFiles).toBeGreaterThan(0);
    expect(await storage.exists(segAfter.merged_key)).toBe(false);
  });

  it("verifies scrypt password hashes and rate limiter windows", () => {
    const hash = hashPassword("super-secret-2026");
    expect(verifyPassword("super-secret-2026", hash)).toBe(true);
    expect(verifyPassword("wrong-password", hash)).toBe(false);

    expect(checkRateLimit("ip:1", 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit("ip:1", 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit("ip:1", 2, 10_000).allowed).toBe(false);
  });

  it("strips hidden_rubric from candidate problem view to prevent prompt leakage", () => {
    const prob = queryOne<{ id: string; hidden_rubric: string }>(
      "SELECT id, hidden_rubric FROM problems WHERE slug = 'smart-schedule-tool'"
    )!;
    expect(prob.hidden_rubric.length).toBeGreaterThan(20);

    const created = createInterviewSession({
      problemId: prob.id,
      candidateName: "Eve",
      expiresInHours: 24,
      adminId: "adm_test",
    });
    const fullSnapshot = JSON.parse(created.session.problem_snapshot_json);
    expect(fullSnapshot.hidden_rubric).toContain("仅面试官");

    const candidateView = toCandidateProblemView(fullSnapshot) as unknown as Record<string, unknown>;
    expect(candidateView.hidden_rubric).toBeUndefined();
    expect(candidateView.description_md).toBeTruthy();
  });

  it("reports LOW confidence honestly on 0-byte failed recording and MEDIUM when redundant snapshots exist", async () => {
    const prob = queryOne<{ id: string }>("SELECT id FROM problems LIMIT 1")!;
    const created = createInterviewSession({
      problemId: prob.id,
      candidateName: "Frank",
      expiresInHours: 24,
      adminId: "adm_test",
    });
    const started = redeemInviteAndStartSession({
      inviteToken: created.inviteToken,
      consentAccepted: true,
      hasMicrophone: false,
    });

    // Simulate failed 0-chunk segment + valid code submission
    const nowIso = new Date().toISOString();
    runSql(
      `INSERT INTO recording_segments
       (id, session_id, seq, mime_type, status, start_offset_ms, duration_ms, chunk_count, total_bytes, started_at, created_at)
       VALUES (?, ?, 1, 'video/webm', 'RECORDING', 0, 0, 0, 0, ?, ?)`,
      generateId("seg"),
      started.session.id,
      nowIso,
      nowIso
    );

    const zipBytes = zipSync({ "README.md": new TextEncoder().encode("# App") });
    const subKey = `sessions/${started.session.id}/submissions/sub1.zip`;
    await storage.putBuffer(subKey, zipBytes);
    runSql(
      `INSERT INTO submissions (id, session_id, filename, archive_key, size_bytes, file_count, file_manifest_json, candidate_notes, created_at)
       VALUES (?, ?, 'app.zip', ?, ?, 1, ?, '', ?)`,
      generateId("sub"),
      started.session.id,
      subKey,
      zipBytes.byteLength,
      JSON.stringify([{ path: "README.md", size: 5, isText: true, language: "md" }]),
      nowIso
    );

    finishCandidateSession({
      sessionId: started.session.id,
      reason: "timeout",
      triggerWorker: false,
    });
    await runPendingJobsOnce();

    const rep = queryOne<{ summary: string; data_integrity_json: string; code_review_json: string }>(
      "SELECT summary, data_integrity_json, code_review_json FROM evaluation_reports WHERE session_id = ?",
      started.session.id
    )!;
    const integrity = JSON.parse(rep.data_integrity_json);
    const codeReview = JSON.parse(rep.code_review_json);
    expect(integrity.confidence).toBe("LOW");
    expect(integrity.impactedJudgment).toBe(true);
    expect(integrity.recordedVideoMs).toBe(0);
    // Must NEVER fabricate HL/LL from deliverables or falsely claim "约 1 分钟" when AI has not run
    expect(rep.summary).toBe("");
    expect(codeReview.highlights).toEqual([]);
    expect(codeReview.concerns).toEqual([]);
    expect(codeReview.deliverables.hasSubmission).toBe(true);
    expect(integrity.impactStatement).toContain("缺失");
    expect(isNoiseConfigFile("app/.dockerignore")).toBe(true);
    expect(isNoiseConfigFile("app/.env")).toBe(true);
    expect(isNoiseConfigFile("app/src/main.ts")).toBe(false);

    // Verify dual-track snapshot fallback elevates confidence to MEDIUM when snapshots exist
    const fallbackIntegrity = computeDataIntegrity({
      session: started.session,
      segments: [
        {
          id: "seg_f",
          session_id: started.session.id,
          seq: 1,
          mime_type: "video/webm",
          status: "FAILED",
          start_offset_ms: 0,
          duration_ms: 0,
          chunk_count: 0,
          total_bytes: 0,
          merged_key: null,
          error_message: "failed",
          started_at: nowIso,
          ended_at: nowIso,
          created_at: nowIso,
        },
      ],
      snapshots: [
        {
          id: "sn1",
          session_id: started.session.id,
          offset_ms: 30_000,
          object_key: "k1",
          size_bytes: 50_000,
          width: 1280,
          height: 720,
          created_at: nowIso,
        },
      ],
      submission: {
        id: "sub1",
        session_id: started.session.id,
        filename: "app.zip",
        archive_key: subKey,
        size_bytes: 100,
        file_count: 1,
        file_manifest_json: "[]",
        candidate_notes: "",
        created_at: nowIso,
      },
      files: [{ path: "README.md", size: 5, isText: true, language: "md" }],
    });
    expect(fallbackIntegrity.confidence).toBe("MEDIUM");
    expect(fallbackIntegrity.impactStatement).toContain("关键帧");
  });

  it("persists multi-provider LLM config cleanly and parses fenced JSON responses", () => {
    saveStoredLlmConfig({
      enabled: true,
      protocol: "anthropic",
      presetId: "anthropic",
      baseUrl: "https://api.anthropic.com",
      apiKey: "sk-ant-test-123456789",
      model: "claude-sonnet-4-5",
      enableVisionAnalysis: true,
    });
    const stored = getStoredLlmConfig();
    expect(stored.protocol).toBe("anthropic");
    expect(stored.model).toBe("claude-sonnet-4-5");
    expect(isLlmReady(stored)).toBe(true);

    // Keep existing key when omitted
    saveStoredLlmConfig({ model: "claude-opus-4-1", keepExistingApiKey: true });
    expect(getStoredLlmConfig().apiKey).toBe("sk-ant-test-123456789");

    const parsed = extractJsonFromLlmText('Here is result:\n```json\n{"ok":true,"score":88}\n```');
    expect(parsed).toEqual({ ok: true, score: 88 });
  });

  it("enforces 40/40/20 orthogonal weighted arithmetic, level thresholds, and R2/R4 hard red-lines", () => {
    // R2: High D3 AI craft (100) must NEVER rescue broken fundamental thinking (D1=45)
    const r2Case = evaluateRubricVerdict({
      targetLevel: "mid",
      scores: {
        thinking_logic: 45,
        architecture_design: 65,
        ai_verification: 100,
      },
      confidence: "HIGH",
      deliveryOffTopicOrEmpty: false,
      integrityRiskFlagged: false,
      modelRecommendation: "YES",
    });
    expect(r2Case.weightedScore).toBe(64);
    expect(r2Case.triggeredRedLines.some((r) => r.code === "R2")).toBe(true);
    expect(r2Case.finalRecommendation).toBe("NO");

    // R4: Missing evidence (confidence=LOW) must cap recommendation to NEEDS_REVIEW even with great code scores
    const r4Case = evaluateRubricVerdict({
      targetLevel: "senior",
      scores: {
        thinking_logic: 88,
        architecture_design: 86,
        ai_verification: 80,
      },
      confidence: "LOW",
      deliveryOffTopicOrEmpty: false,
      integrityRiskFlagged: false,
      modelRecommendation: "STRONG_YES",
    });
    expect(r4Case.triggeredRedLines.some((r) => r.code === "R4")).toBe(true);
    expect(r4Case.finalRecommendation).toBe("NEEDS_REVIEW");

    // Level thresholds: same scores pass mid, miss senior highlight (>=80), fail staff (>=80 each)
    const midPass = evaluateRubricVerdict({
      targetLevel: "mid",
      scores: {
        thinking_logic: 76,
        architecture_design: 74,
        ai_verification: 78,
      },
      confidence: "HIGH",
      deliveryOffTopicOrEmpty: false,
      integrityRiskFlagged: false,
      modelRecommendation: "YES",
    });
    expect(midPass.levelPassed).toBe(true);
    expect(midPass.finalRecommendation).toBe("YES");

    const staffFail = evaluateRubricVerdict({
      targetLevel: "staff",
      scores: {
        thinking_logic: 76,
        architecture_design: 74,
        ai_verification: 78,
      },
      confidence: "HIGH",
      deliveryOffTopicOrEmpty: false,
      integrityRiskFlagged: false,
      modelRecommendation: "YES",
    });
    expect(staffFail.levelPassed).toBe(false);
    expect(staffFail.finalRecommendation).toBe("NEEDS_REVIEW");
  });

  it("seeds idempotent demo sessions with real code archives and 40/40/20 evaluation reports", async () => {
    const { seedDemoSessions, DEMO_SESSION_IDS } = await import("../src/lib/demo-seed");
    const first = await seedDemoSessions();
    expect(first.created).toEqual([DEMO_SESSION_IDS.SENIOR_PASS, DEMO_SESSION_IDS.REDLINE_NO]);

    // Second call must be strictly idempotent
    const second = await seedDemoSessions();
    expect(second.created).toEqual([]);
    expect(second.existing).toEqual([DEMO_SESSION_IDS.SENIOR_PASS, DEMO_SESSION_IDS.REDLINE_NO]);

    const passRep = queryOne<{ recommendation: string; scores_json: string }>(
      "SELECT recommendation, scores_json FROM evaluation_reports WHERE session_id = ?",
      DEMO_SESSION_IDS.SENIOR_PASS
    )!;
    expect(passRep.recommendation).toBe("STRONG_YES");
    expect(JSON.parse(passRep.scores_json)).toEqual({
      thinking_logic: 86,
      architecture_design: 84,
      ai_verification: 80,
    });

    const noRep = queryOne<{ recommendation: string }>(
      "SELECT recommendation FROM evaluation_reports WHERE session_id = ?",
      DEMO_SESSION_IDS.REDLINE_NO
    )!;
    expect(noRep.recommendation).toBe("NO");
  });
});
