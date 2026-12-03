"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  Code2,
  Compass,
  Download,
  FileCode2,
  Film,
  FolderArchive,
  Info,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  DECISION_META,
  formatBytes,
  formatDateTime,
  formatOffsetMs,
  RECOMMENDATION_META,
  SESSION_STATUS_META,
} from "@/lib/client/format";
import {
  CORE_EVALUATION_DIMENSIONS,
  DIMENSION_LABEL_MAP,
  DIMENSION_META_MAP,
  LEVEL_THRESHOLDS,
  scoreToBarsGrade,
  type RubricVerdictResult,
  type TargetLevel,
} from "@/lib/dimensions";
import type {
  DataIntegrityReport,
  ProblemSnapshot,
  RecordingSegmentRecord,
  RecordingSnapshotRecord,
  RedFlagItem,
  SubmissionFileEntry,
  TimelineBookmark,
} from "@/lib/types";

interface DeliverableSummary {
  hasSubmission: boolean;
  filename: string;
  sizeBytes: number;
  totalFiles: number;
  sourceFilesCount: number;
  hasReadme: boolean;
  hasTests: boolean;
  languageBreakdown: Array<{ language: string; count: number }>;
  candidateNotes: string;
  uploadedAt: string | null;
}

interface SessionDetailResponse {
  session: {
    id: string;
    problem: ProblemSnapshot;
    candidate_name: string;
    candidate_role: string;
    candidate_email: string;
    target_level?: TargetLevel;
    invite_expires_at: string;
    invite_redeemed_at: string | null;
    status: string;
    duration_minutes: number;
    started_at: string | null;
    deadline_at: string | null;
    submitted_at: string | null;
    completed_at: string | null;
    has_microphone: boolean;
    retention_expires_at: string | null;
    human_decision: string;
    human_notes: string;
    reviewed_by: string | null;
    reviewed_at: string | null;
    created_at: string;
  };
  segments: RecordingSegmentRecord[];
  snapshots?: RecordingSnapshotRecord[];
  submissions: Array<{
    id: string;
    filename: string;
    size_bytes: number;
    file_count: number;
    candidate_notes: string;
    created_at: string;
    files: SubmissionFileEntry[];
  }>;
  events: Array<{
    id: string;
    event_type: string;
    offset_ms: number;
    occurred_at: string;
    payload: Record<string, unknown>;
  }>;
  report: {
    status: string;
    mode: string;
    recommendation: string;
    summary: string;
    scores: Record<string, number>;
    checklist: Array<{ id: string; label: string; status: string; note: string }>;
    timeline: TimelineBookmark[];
    red_flags: RedFlagItem[];
    code_review: {
      verdict_headline?: string;
      dimension_notes?: Record<string, string>;
      highlights?: string[];
      concerns?: string[];
      referenced_files?: string[];
      next_round_focus?: string[];
      rubric_verdict?: RubricVerdictResult;
      deliverables?: DeliverableSummary;
    };
    data_integrity?: DataIntegrityReport;
    model_info: string;
    error_message: string | null;
    updated_at: string;
  } | null;
  audits: Array<{
    id: string;
    actor_type: string;
    action: string;
    meta_json: string;
    created_at: string;
  }>;
}

function buildMarkdownExport(detail: SessionDetailResponse): string {
  const s = detail.session;
  const r = detail.report;
  const decLabel = DECISION_META[s.human_decision]?.label || s.human_decision;
  const recLabel = r ? RECOMMENDATION_META[r.recommendation]?.label || r.recommendation : "暂无";
  const levelLabel = LEVEL_THRESHOLDS[s.target_level || "senior"]?.label || "高级工程师";
  const rv = r?.code_review?.rubric_verdict;

  const lines: string[] = [
    `# 技术一面面试评价 — ${s.candidate_name}${s.candidate_role ? `（${s.candidate_role}）` : ""}`,
    "",
    `- **目标职级**：${levelLabel}${rv ? `（${rv.levelPassed ? "达标" : "未达门槛"}）` : ""}`,
    `- **考察题目**：${s.problem.title}`,
    `- **系统建议**：${recLabel}${rv ? ` · 80/20加权 ${rv.weightedScore}/100（根本思维 ${rv.fundamentalScore} / 工具执行 ${rv.craftScore}）` : ""}`,
    `- **面试官最终结论**：${decLabel}${s.human_notes ? ` — ${s.human_notes}` : ""}`,
  ];

  if (r?.data_integrity?.impactedJudgment) {
    lines.push(
      `- **评估前提说明（置信度 ${r.data_integrity.confidence}）**：${r.data_integrity.impactStatement}`
    );
  }

  if (r && r.mode === "AI_FULL") {
    lines.push("", "## 一、综合评价", "");
    if (r.code_review?.verdict_headline) {
      lines.push(`**核心定论**：${r.code_review.verdict_headline}`, "");
    }
    lines.push(r.summary);

    lines.push("", "## 二、能力维度评估（40/40/20 三维正交 · BARS L1~L4）", "");
    for (const d of CORE_EVALUATION_DIMENSIONS) {
      const val = r.scores?.[d.key];
      if (typeof val === "number") {
        const grade = scoreToBarsGrade(val);
        const note = r.code_review?.dimension_notes?.[d.key] || "";
        lines.push(`- **${d.code}. ${d.label}（权重 ${d.weight}%）**：${grade}（${val}/100）${note ? ` — ${note}` : ""}`);
      }
    }

    lines.push("", "## 三、HL（Highlights · 候选人亮点）", "");
    if ((r.code_review?.highlights?.length || 0) > 0) {
      for (const h of r.code_review.highlights!) lines.push(`- ${h}`);
    } else {
      lines.push("- 本次面试未体现明显工程能力亮点。");
    }

    lines.push("", "## 四、LL（Lowlights · 短板与风险）", "");
    if ((r.code_review?.concerns?.length || 0) > 0) {
      for (const c of r.code_review.concerns!) lines.push(`- ${c}`);
    } else {
      lines.push("- 暂未发现明显短板。");
    }

    if ((r.code_review?.next_round_focus?.length || 0) > 0) {
      lines.push("", "## 五、建议二面深挖方向", "");
      for (const q of r.code_review.next_round_focus!) lines.push(`- ${q}`);
    }
  }

  return lines.join("\n");
}

export function ReviewWorkbenchClient({ sessionId }: { sessionId: string }) {
  const [detail, setDetail] = useState<SessionDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [evidenceTab, setEvidenceTab] = useState<"code" | "video" | "snapshots" | "audit">("code");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activeSegmentIdx, setActiveSegmentIdx] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [lightboxSnap, setLightboxSnap] = useState<RecordingSnapshotRecord | null>(null);

  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<{ content: string; truncated: boolean } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  const [decision, setDecision] = useState("PENDING");
  const [humanNotes, setHumanNotes] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/sessions/${sessionId}`, { cache: "no-store" });
        if (res.status === 401) {
          setError("登录已失效，请返回控制台重新登录");
          return;
        }
        if (!res.ok) {
          setError("无法加载该面试记录");
          return;
        }
        const data = (await res.json()) as SessionDetailResponse;
        setDetail(data);
        setDecision((prev) => (silent ? prev : data.session.human_decision));
        setHumanNotes((prev) => (silent ? prev : data.session.human_notes || ""));
      } catch {
        if (!silent) setError("网络请求失败");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [sessionId]
  );

  useEffect(() => {
    void loadDetail(false);
  }, [loadDetail]);

  const isEvaluating =
    detail?.session.status === "PROCESSING" ||
    detail?.session.status === "SUBMITTED" ||
    detail?.report?.status === "RUNNING" ||
    detail?.report?.status === "PENDING";

  useEffect(() => {
    if (!isEvaluating) return;
    const timer = setInterval(() => {
      void loadDetail(true);
    }, 3000);
    return () => clearInterval(timer);
  }, [isEvaluating, loadDetail]);

  useEffect(() => {
    if (!detail) return;
    const hasVideo = detail.segments.some((s) => s.status === "READY" && s.merged_key);
    const hasSnapshots = (detail.snapshots?.length ?? 0) > 0;
    if (hasVideo) {
      setEvidenceTab("video");
    } else if (hasSnapshots) {
      setEvidenceTab("snapshots");
    } else {
      setEvidenceTab("code");
    }
  }, [detail?.session.id]);

  const playableSegments = (detail?.segments || []).filter(
    (s) => s.status === "READY" && s.merged_key
  );
  const currentSegment = playableSegments[activeSegmentIdx] || null;
  const latestSubmission = detail?.submissions[0] || null;

  const seekToGlobalOffset = (offsetMs: number) => {
    setEvidenceTab("video");
    if (playableSegments.length === 0) return;
    let targetIdx = 0;
    let localSeconds = Math.max(0, offsetMs / 1000);
    for (let i = 0; i < playableSegments.length; i++) {
      const seg = playableSegments[i];
      const segStart = seg.start_offset_ms || 0;
      const segEnd = segStart + (seg.duration_ms || 0);
      if (offsetMs >= segStart && (offsetMs <= segEnd || i === playableSegments.length - 1)) {
        targetIdx = i;
        localSeconds = Math.max(0, (offsetMs - segStart) / 1000);
        break;
      }
    }
    const applySeek = () => {
      const video = videoRef.current;
      if (!video) return;
      video.currentTime = localSeconds;
      video.playbackRate = playbackRate;
      void video.play().catch(() => {});
    };
    if (targetIdx !== activeSegmentIdx) {
      setActiveSegmentIdx(targetIdx);
      setTimeout(applySeek, 300);
    } else {
      setTimeout(applySeek, 80);
    }
  };

  const openCodeFile = async (submissionId: string, filePath: string) => {
    setEvidenceTab("code");
    setSelectedFilePath(filePath);
    setLoadingFile(true);
    try {
      const res = await fetch(
        `/api/admin/sessions/${sessionId}/submissions/${submissionId}/file?path=${encodeURIComponent(filePath)}`
      );
      if (res.ok) {
        const data = (await res.json()) as { content: string; truncated: boolean };
        setFileContent(data);
      } else {
        setFileContent({ content: "无法加载文件内容", truncated: false });
      }
    } finally {
      setLoadingFile(false);
    }
  };

  const handleSaveReview = async (overrideDecision?: string) => {
    const nextDecision = overrideDecision || decision;
    setDecision(nextDecision);
    setSavingReview(true);
    setToast(null);
    try {
      const res = await fetch(`/api/admin/sessions/${sessionId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision: nextDecision, notes: humanNotes }),
      });
      if (res.ok) {
        setToast("面试官拍板结论已保存");
        await loadDetail(true);
      }
    } finally {
      setSavingReview(false);
    }
  };

  const handleReEvaluate = async () => {
    setToast("已触发重新生成面试评价，正在后台分析并自动刷新...");
    const res = await fetch(`/api/admin/sessions/${sessionId}/re-evaluate`, { method: "POST" });
    if (res.ok) {
      await loadDetail(true);
    }
  };

  const handleCopyMarkdownReport = async () => {
    if (!detail) return;
    await navigator.clipboard.writeText(buildMarkdownExport(detail));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2000);
  };

  const handlePurgeMedia = async () => {
    if (!confirm("确认永久销毁本场次的所有录屏文件、截图与代码包？该操作不可恢复。")) return;
    const res = await fetch(`/api/admin/sessions/${sessionId}/media`, { method: "DELETE" });
    if (res.ok) {
      setToast("本场次媒体文件已彻底销毁");
      await loadDetail(true);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <RefreshCw className="h-5 w-5 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-50">
        <p className="text-sm text-rose-700">{error || "记录不存在"}</p>
        <Link href="/admin" className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white">
          返回控制台
        </Link>
      </div>
    );
  }

  const s = detail.session;
  const r = detail.report;
  const hasAiEvaluation = Boolean(r && r.mode === "AI_FULL" && Object.keys(r.scores || {}).length > 0);
  const rubricVerdict = r?.code_review?.rubric_verdict;
  const deliverables = r?.code_review?.deliverables;
  const targetLevelLabel = LEVEL_THRESHOLDS[s.target_level || "senior"]?.label || "高级工程师";
  const stMeta = SESSION_STATUS_META[s.status] || {
    label: s.status,
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  };
  const decMeta = DECISION_META[s.human_decision] || DECISION_META.PENDING;
  const recMeta = r ? RECOMMENDATION_META[r.recommendation] : null;
  const integrity = r?.data_integrity;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 pb-24">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回列表
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-bold text-slate-900">{s.candidate_name}</h1>
                <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  {targetLevelLabel}
                </span>
                {s.candidate_role && <span className="text-xs text-slate-500">{s.candidate_role}</span>}
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${stMeta.badgeClass}`}>
                  {stMeta.label}
                </span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${decMeta.badgeClass}`}>
                  {decMeta.label}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                题目：{s.problem.title} · {formatDateTime(s.started_at)} ~ {formatDateTime(s.submitted_at)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {toast && (
              <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
                {toast}
              </span>
            )}
            <button
              type="button"
              onClick={handleCopyMarkdownReport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {copiedReport ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <ClipboardCopy className="h-3.5 w-3.5" />
              )}
              {copiedReport ? "已复制正式面评" : "复制正式面评"}
            </button>
            <button
              type="button"
              onClick={handleReEvaluate}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isEvaluating ? "animate-spin text-indigo-600" : ""}`} />
              重新生成面评
            </button>
            <button
              type="button"
              onClick={handlePurgeMedia}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              销毁媒体
            </button>
          </div>
        </div>
      </header>

      {/* DOMAIN B: Independent Assessment Context & Data Integrity Strip (strictly separated from candidate HL/LL) */}
      <div className="mx-auto w-full max-w-[1440px] px-4 pt-4 sm:px-6">
        {isEvaluating && (
          <div className="mb-3 flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-950">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
            <span>
              <strong>AI 正在按 40/40/20 三维正交标准撰写正式面试评价...</strong>
              （已精简核心代码采样以加速推理，页面每 3 秒自动刷新）
            </span>
          </div>
        )}

        {r?.error_message && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>
                <strong>AI 评价调用异常：</strong>
                {r.error_message}
              </span>
            </div>
            <button
              type="button"
              onClick={handleReEvaluate}
              className="rounded-lg bg-rose-700 px-3 py-1 font-semibold text-white hover:bg-rose-800"
            >
              立即重试
            </button>
          </div>
        )}

        {integrity && integrity.impactedJudgment && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              integrity.confidence === "LOW"
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-slate-200 bg-white text-slate-700"
            }`}
          >
            <div className="flex items-center gap-2">
              <Info className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <strong>评估前提（置信度 {integrity.confidence}）：</strong>
                {integrity.impactStatement}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[11px] text-amber-800">
              录屏覆盖 {integrity.videoCoveragePct}% · 关键帧 {integrity.snapshotCount} 张 · 代码{" "}
              {integrity.codeFileCount} 文件
            </span>
          </div>
        )}
      </div>

      {/* Main Split: DOMAIN A (Pure Candidate Evaluation, 7 cols) + DOMAIN C (Deliverables & Evidence, 5 cols) */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 gap-6 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* DOMAIN A: INTERVIEW EVALUATION (PURELY ABOUT THE CANDIDATE) */}
        <article className="space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            {/* Evaluation Header */}
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-indigo-600">
                    <Sparkles className="h-3.5 w-3.5" />
                    技术一面面试评价（对人能力评估）
                  </span>
                  {hasAiEvaluation && recMeta && (
                    <span className={`rounded-full px-3 py-0.5 text-xs font-bold ${recMeta.badgeClass}`}>
                      {recMeta.label}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  {hasAiEvaluation
                    ? r?.code_review?.verdict_headline || `${s.candidate_name} · 一面能力评估`
                    : "等待生成 AI 面试评价"}
                </h2>
                <div className="text-[11px] text-slate-400">
                  标准：40/40/20 三维正交（BARS L1~L4） · 目标职级：{targetLevelLabel}
                  {r?.model_info ? ` · ${r.model_info}` : ""}
                </div>
              </div>

              {rubricVerdict && (
                <div className="flex items-stretch gap-2">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center">
                    <div className="text-[11px] text-slate-500">80/20 加权总分</div>
                    <div
                      className={`mt-0.5 text-2xl font-extrabold ${
                        rubricVerdict.weightedScore >= 75
                          ? "text-emerald-600"
                          : rubricVerdict.weightedScore >= 55
                            ? "text-amber-600"
                            : "text-rose-600"
                      }`}
                    >
                      {rubricVerdict.weightedScore}
                      <span className="text-xs font-normal text-slate-400"> / 100</span>
                    </div>
                  </div>
                  <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-[11px] text-slate-600">
                    <div>
                      根本思维 (80%)：
                      <strong className="font-mono text-slate-900">
                        {rubricVerdict.fundamentalScore}
                      </strong>
                    </div>
                    <div className="mt-0.5">
                      工具执行 (20%)：
                      <strong className="font-mono text-slate-900">
                        {rubricVerdict.craftScore}
                      </strong>
                    </div>
                    <div className="mt-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          rubricVerdict.levelPassed
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {targetLevelLabel}：{rubricVerdict.levelPassed ? "达标" : "未达门槛"}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Hard Red-lines & Level Gaps (only when AI evaluated) */}
            {rubricVerdict &&
              (rubricVerdict.triggeredRedLines.length > 0 ||
                rubricVerdict.levelGapReasons.length > 0) && (
                <div className="mt-5 space-y-2">
                  {rubricVerdict.triggeredRedLines.map((rl) => (
                    <div
                      key={rl.code}
                      className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div>
                        <div className="font-bold">{rl.title}</div>
                        <div className="mt-0.5 opacity-90">{rl.detail}</div>
                      </div>
                    </div>
                  ))}
                  {rubricVerdict.levelGapReasons.length > 0 && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                      <div className="font-semibold text-slate-900">
                        与【{targetLevelLabel}】门槛的差距：
                      </div>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px]">
                        {rubricVerdict.levelGapReasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

            {/* Executive Summary */}
            {hasAiEvaluation && r?.summary ? (
              <div className="mt-5">
                <h3 className="text-xs font-bold tracking-wide text-slate-500">综合面评</h3>
                <p className="mt-2 rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">
                  {r.summary}
                </p>
              </div>
            ) : (
              <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center">
                <p className="text-sm font-semibold text-slate-800">
                  {r?.error_message
                    ? "本次 AI 面评生成未完成，未生成任何虚假占位评价"
                    : "尚未生成 AI 面试评价"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  请确认控制台“AI 模型设置”已配置并点击右上角“重新生成面评”，系统将严格按下方 40/40/20 三维正交标准输出对人的能力评价。
                </p>
              </div>
            )}

            {/* ALWAYS VISIBLE: 40/40/20 Three Orthogonal Dimensions Matrix */}
            <div className="mt-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold tracking-wide text-slate-500">
                  三维正交能力评估（80% 人的根本能力 · 20% AI 协同与落地）
                </h3>
                <span className="text-[11px] text-slate-400">思维 40% · 架构设计 40% · AI 协同 20%</span>
              </div>
              <div className="mt-2.5 grid gap-3 md:grid-cols-3">
                {CORE_EVALUATION_DIMENSIONS.map((dim) => {
                  const val = hasAiEvaluation ? r?.scores?.[dim.key] : undefined;
                  const hasVal = typeof val === "number";
                  const grade = hasVal ? scoreToBarsGrade(val) : null;
                  const note = hasAiEvaluation ? r?.code_review?.dimension_notes?.[dim.key] : undefined;
                  const barColor = !hasVal
                    ? "bg-slate-200"
                    : val >= 85
                      ? "bg-emerald-600"
                      : val >= 70
                        ? "bg-emerald-500"
                        : val >= 50
                          ? "bg-amber-500"
                          : "bg-rose-500";
                  const gradeCls =
                    grade === "L4"
                      ? "bg-emerald-100 text-emerald-800"
                      : grade === "L3"
                        ? "bg-emerald-50 text-emerald-700"
                        : grade === "L2"
                          ? "bg-amber-50 text-amber-800"
                          : grade === "L1"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-slate-100 text-slate-400";
                  return (
                    <div key={dim.key} className="rounded-xl border border-slate-200 p-4">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {dim.code}. {dim.label}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              dim.layer === "fundamental"
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {dim.weight}%
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${gradeCls}`}>
                            {grade || "待评"}
                          </span>
                          <span className="font-mono font-bold text-slate-900">
                            {hasVal ? val : "—"}
                          </span>
                        </div>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-400">{dim.shortDesc}</div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: hasVal ? `${Math.max(2, Math.min(100, val))}%` : "0%" }}
                        />
                      </div>
                      <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                        {note || (hasVal ? "暂无文字展开。" : "待 AI 生成该维度的具体能力评语。")}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Legacy dimension fallback only if an old report has legacy keys */}
              {hasAiEvaluation &&
                Object.keys(r?.scores || {}).some((k) => !DIMENSION_META_MAP[k]) && (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-500">
                    历史旧版维度分：
                    {Object.entries(r?.scores || {})
                      .filter(([k]) => !DIMENSION_META_MAP[k])
                      .map(([k, v]) => `${DIMENSION_LABEL_MAP[k] || k}: ${v}`)
                      .join(" · ")}
                    （点击右上角“重新生成面评”即可升级为新版 40/40/20 三维标准）
                  </div>
                )}
            </div>

            {/* HL (Highlights) & LL (Lowlights) — Strictly Candidate Capability Evaluation */}
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  HL（Highlights · 候选人亮点评价）
                </h3>
                {hasAiEvaluation ? (
                  (r?.code_review?.highlights?.length || 0) > 0 ? (
                    <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                      {r!.code_review.highlights!.map((h, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2.5 text-xs text-slate-500">
                      本次面试未观察到明显的思维或工程能力亮点。
                    </p>
                  )
                ) : (
                  <p className="mt-2.5 text-xs text-slate-400">待生成对候选人的能力亮点评价。</p>
                )}
              </div>

              <div className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-rose-950">
                  <XCircle className="h-4 w-4 text-rose-600" />
                  LL（Lowlights · 短板与风险评价）
                </h3>
                {hasAiEvaluation ? (
                  (r?.code_review?.concerns?.length || 0) > 0 ? (
                    <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                      {r!.code_review.concerns!.map((c, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2.5 text-xs text-slate-500">未发现明显能力短板。</p>
                  )
                ) : (
                  <p className="mt-2.5 text-xs text-slate-400">待生成对候选人的能力短板评价。</p>
                )}
              </div>
            </div>

            {/* Next Round Focus */}
            {hasAiEvaluation && (r?.code_review?.next_round_focus?.length || 0) > 0 && (
              <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                  <Compass className="h-4 w-4 text-indigo-600" />
                  给二面面试官的建议深挖方向
                </h3>
                <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-700">
                  {r!.code_review.next_round_focus!.map((q, idx) => (
                    <li key={idx}>{q}</li>
                  ))}
                </ol>
              </div>
            )}

            {/* Referenced Core Source Files (only clean non-dotfile paths from AI review) */}
            {hasAiEvaluation &&
              (r?.code_review?.referenced_files?.length || 0) > 0 &&
              latestSubmission && (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <div className="text-[11px] font-semibold text-slate-500">
                    面评引用的关键代码依据（点击在右侧直接定位源码）：
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {r!.code_review.referenced_files!.map((filePath) => (
                      <button
                        key={filePath}
                        type="button"
                        onClick={() => openCodeFile(latestSubmission.id, filePath)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/50 px-2.5 py-1 font-mono text-[11px] text-indigo-800 hover:bg-indigo-100"
                      >
                        <FileCode2 className="h-3 w-3" />
                        {filePath}
                      </button>
                    ))}
                  </div>
                </div>
              )}
          </div>
        </article>

        {/* DOMAIN C: INDEPENDENT DELIVERABLES & PROCESS EVIDENCE */}
        <aside className="flex flex-col space-y-4 lg:col-span-5">
          {/* Deliverables Fact Card (Strictly separated from candidate evaluation) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <FolderArchive className="h-4 w-4 text-slate-600" />
                本场交付资料清单（客观事实，独立于面评）
              </h2>
              {latestSubmission && (
                <a
                  href={`/api/admin/sessions/${s.id}/submissions/${latestSubmission.id}/file?download=1`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3 w-3" />
                  下载代码包
                </a>
              )}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl bg-slate-50 p-2.5">
                <div className="text-[10px] text-slate-400">代码交付包</div>
                <div className="mt-0.5 truncate font-semibold text-slate-800">
                  {latestSubmission ? latestSubmission.filename : "未上传"}
                </div>
                {latestSubmission && (
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    {latestSubmission.file_count} 文件 · {formatBytes(latestSubmission.size_bytes)}
                    {deliverables?.hasReadme ? " · 含 README" : ""}
                    {deliverables?.hasTests ? " · 含测试" : ""}
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-slate-50 p-2.5">
                <div className="text-[10px] text-slate-400">录屏与过程截图</div>
                <div className="mt-0.5 font-semibold text-slate-800">
                  {playableSegments.length > 0
                    ? `${playableSegments.length} 段 (${formatOffsetMs(integrity?.recordedVideoMs || 0)})`
                    : "无有效主视频"}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-500">
                  关键帧 {detail.snapshots?.length ?? 0} 张 ·{" "}
                  {s.has_microphone ? "含麦克风" : "无麦克风"}
                </div>
              </div>
            </div>

            {deliverables && deliverables.languageBreakdown.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                <span>代码类型分布：</span>
                {deliverables.languageBreakdown.map((l) => (
                  <span key={l.language} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
                    {l.language} ({l.count})
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Evidence Inspector Tabs */}
          <div className="flex flex-1 flex-col rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap border-b border-slate-200 px-3 pt-3">
              {[
                { id: "code" as const, label: `交付代码 (${latestSubmission?.file_count ?? 0})`, icon: Code2 },
                { id: "video" as const, label: `录屏 (${playableSegments.length})`, icon: Film },
                { id: "snapshots" as const, label: `关键帧 (${detail.snapshots?.length ?? 0})`, icon: Camera },
                { id: "audit" as const, label: "分段与审计", icon: Shield },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEvidenceTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-xs font-semibold transition ${
                    evidenceTab === tab.id
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <tab.icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {evidenceTab === "code" && (
                <div className="space-y-3">
                  {latestSubmission ? (
                    <>
                      {latestSubmission.candidate_notes && (
                        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-slate-700">
                          <div className="font-semibold text-indigo-900">候选人自述备注</div>
                          <p className="mt-1 whitespace-pre-wrap">{latestSubmission.candidate_notes}</p>
                        </div>
                      )}

                      <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                        {latestSubmission.files.map((f) => (
                          <button
                            key={f.path}
                            type="button"
                            onClick={() => openCodeFile(latestSubmission.id, f.path)}
                            className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                              selectedFilePath === f.path
                                ? "bg-indigo-50 font-semibold text-indigo-700"
                                : "text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate font-mono text-[11px]">
                              <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                              {f.path}
                            </span>
                            <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                              {formatBytes(f.size)}
                            </span>
                          </button>
                        ))}
                      </div>

                      {selectedFilePath && (
                        <div className="overflow-hidden rounded-xl border border-slate-200">
                          <div className="flex items-center justify-between bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-200">
                            <span className="truncate">{selectedFilePath}</span>
                            {fileContent?.truncated && (
                              <span className="ml-2 shrink-0 text-amber-300">大文件已截断</span>
                            )}
                          </div>
                          <pre className="max-h-96 overflow-auto bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
                            {loadingFile ? "加载中..." : fileContent?.content || ""}
                          </pre>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="py-8 text-center text-xs text-slate-400">候选人未上传代码压缩包。</p>
                  )}
                </div>
              )}

              {evidenceTab === "video" && (
                <div className="space-y-4">
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
                    {currentSegment ? (
                      <video
                        ref={videoRef}
                        key={currentSegment.id}
                        src={`/api/admin/sessions/${s.id}/recordings/${currentSegment.id}/stream`}
                        controls
                        onLoadedMetadata={() => {
                          if (videoRef.current) videoRef.current.playbackRate = playbackRate;
                        }}
                        onEnded={() => {
                          if (activeSegmentIdx < playableSegments.length - 1) {
                            setActiveSegmentIdx((i) => i + 1);
                          }
                        }}
                        className="aspect-video w-full bg-black"
                      />
                    ) : (
                      <div className="flex aspect-video flex-col items-center justify-center gap-2 p-4 text-center text-slate-400">
                        <Film className="h-7 w-7" />
                        <p className="text-xs">
                          {detail.segments.some((seg) => seg.status === "DELETED")
                            ? "该场次录屏录像已被销毁"
                            : "本场次暂无可播放的主录屏视频"}
                        </p>
                      </div>
                    )}

                    {playableSegments.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900 px-3 py-2 text-[11px] text-slate-300">
                        <div className="flex flex-wrap items-center gap-1">
                          {playableSegments.map((seg, idx) => (
                            <button
                              key={seg.id}
                              type="button"
                              onClick={() => setActiveSegmentIdx(idx)}
                              className={`rounded px-2 py-0.5 font-medium ${
                                idx === activeSegmentIdx
                                  ? "bg-indigo-600 text-white"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              #{seg.seq} ({formatOffsetMs(seg.duration_ms)})
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-1">
                          {[1, 1.5, 2].map((rate) => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => {
                                setPlaybackRate(rate);
                                if (videoRef.current) videoRef.current.playbackRate = rate;
                              }}
                              className={`rounded px-1.5 py-0.5 font-semibold ${
                                playbackRate === rate
                                  ? "bg-white text-slate-900"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {rate}x
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <Clock className="h-3.5 w-3.5 text-indigo-600" />
                      时间轴锚点（点击跳秒）
                    </h3>
                    <div className="mt-2 space-y-2">
                      {(r?.timeline || []).map((bm, idx) => (
                        <button
                          key={`${bm.offset_ms}-${idx}`}
                          type="button"
                          onClick={() => seekToGlobalOffset(bm.offset_ms)}
                          className="flex w-full items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40"
                        >
                          <span className="shrink-0 rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                            {formatOffsetMs(bm.offset_ms)}
                          </span>
                          <div className="min-w-0 flex-1 text-xs">
                            <div className="font-semibold text-slate-900">{bm.label}</div>
                            <div className="mt-0.5 text-[11px] text-slate-500">{bm.detail}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {evidenceTab === "snapshots" && (
                <div>
                  {(detail.snapshots?.length ?? 0) > 0 ? (
                    <div className="grid grid-cols-2 gap-3">
                      {detail.snapshots!.map((snap) => (
                        <button
                          key={snap.id}
                          type="button"
                          onClick={() => setLightboxSnap(snap)}
                          className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-left transition hover:border-indigo-400"
                        >
                          <img
                            src={`/api/admin/sessions/${s.id}/snapshots/${snap.id}`}
                            alt={`过程关键帧 ${formatOffsetMs(snap.offset_ms)}`}
                            loading="lazy"
                            className="aspect-video w-full object-cover"
                          />
                          <div className="flex items-center justify-between bg-white px-2 py-1 text-[11px]">
                            <span className="font-mono font-semibold text-slate-800">
                              {formatOffsetMs(snap.offset_ms)}
                            </span>
                            <span className="text-slate-400">{formatBytes(snap.size_bytes)}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-xs text-slate-400">
                      暂无过程关键帧截图（新场次每 30 秒自动捕获并独立落盘）。
                    </p>
                  )}
                </div>
              )}

              {evidenceTab === "audit" && (
                <div className="space-y-4 text-xs">
                  <div>
                    <h3 className="font-bold text-slate-900">录屏分段明细</h3>
                    <div className="mt-2 space-y-2">
                      {detail.segments.map((seg) => (
                        <div key={seg.id} className="rounded-xl border border-slate-200 p-3">
                          <div className="flex items-center justify-between font-semibold text-slate-800">
                            <span>分段 #{seg.seq}</span>
                            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px]">
                              {seg.status}
                            </span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500">
                            分片 {seg.chunk_count} · 体积 {formatBytes(seg.total_bytes)} · 时长{" "}
                            {formatOffsetMs(seg.duration_ms)}
                          </div>
                          {seg.error_message && (
                            <div className="mt-1 text-[11px] text-rose-600">{seg.error_message}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-bold text-slate-900">安全审计轨迹</h3>
                    <div className="mt-2 space-y-1.5">
                      {detail.audits.map((a) => (
                        <div key={a.id} className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                          <span className="font-semibold text-slate-900">{a.action}</span> ·{" "}
                          {formatDateTime(a.created_at)}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Snapshot Lightbox */}
      {lightboxSnap && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxSnap(null)}
        >
          <div
            className="w-full max-w-5xl overflow-hidden rounded-2xl bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3 text-xs text-slate-200">
              <div className="flex items-center gap-3">
                <span className="rounded bg-indigo-600 px-2 py-0.5 font-mono font-semibold text-white">
                  {formatOffsetMs(lightboxSnap.offset_ms)}
                </span>
                <span>
                  {lightboxSnap.width}×{lightboxSnap.height} · {formatBytes(lightboxSnap.size_bytes)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {playableSegments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      seekToGlobalOffset(lightboxSnap.offset_ms);
                      setLightboxSnap(null);
                    }}
                    className="rounded-lg bg-white px-3 py-1 font-semibold text-slate-900 hover:bg-slate-100"
                  >
                    跳到视频此时刻
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setLightboxSnap(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <img
              src={`/api/admin/sessions/${s.id}/snapshots/${lightboxSnap.id}`}
              alt="关键帧预览"
              className="max-h-[80vh] w-full bg-black object-contain"
            />
          </div>
        </div>
      )}

      {/* Sticky Human Review Decision Bar */}
      <footer className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 shadow-lg backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-[260px] flex-1 items-center gap-3">
            <span className="shrink-0 text-xs font-bold text-slate-800">面试官拍板：</span>
            <input
              type="text"
              value={humanNotes}
              onChange={(e) => setHumanNotes(e.target.value)}
              placeholder="补充你的最终评语（将同步写入一键复制的正式面评）..."
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={savingReview}
              onClick={() => handleSaveReview("PASS")}
              className={`inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                decision === "PASS"
                  ? "bg-emerald-600 text-white ring-2 ring-emerald-200"
                  : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              通过 · 进二面
            </button>
            <button
              type="button"
              disabled={savingReview}
              onClick={() => handleSaveReview("HOLD")}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                decision === "HOLD"
                  ? "bg-amber-600 text-white"
                  : "border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
              }`}
            >
              待定
            </button>
            <button
              type="button"
              disabled={savingReview}
              onClick={() => handleSaveReview("REJECT")}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                decision === "REJECT"
                  ? "bg-rose-600 text-white"
                  : "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
              }`}
            >
              不通过
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
