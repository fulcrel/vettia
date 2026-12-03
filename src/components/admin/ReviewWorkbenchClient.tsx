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
  RefreshCw,
  Shield,
  ShieldAlert,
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

const CHECKLIST_STATUS_LABELS: Record<string, { text: string; cls: string }> = {
  VERIFIED: { text: "已验证", cls: "bg-emerald-50 text-emerald-700" },
  PARTIAL: { text: "部分达成", cls: "bg-amber-50 text-amber-800" },
  UNVERIFIED: { text: "无法验证 / 待核查", cls: "bg-slate-100 text-slate-600" },
};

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
    `- **考察题目**：${s.problem.title}`,
    `- **目标职级门槛**：${levelLabel}`,
    `- **面试时间**：${formatDateTime(s.started_at)} ~ ${formatDateTime(s.submitted_at)}`,
    `- **系统建议**：${recLabel}${rv ? `（80/20 加权总分 ${rv.weightedScore}/100 · 根本能力 ${rv.fundamentalScore} · 工具执行 ${rv.craftScore}）` : ""}`,
    `- **面试官最终拍板**：${decLabel}${s.human_notes ? `（${s.human_notes}）` : ""}`,
  ];

  if (r?.data_integrity?.confidence) {
    lines.push(
      `- **证据置信度**：${r.data_integrity.confidence}（${r.data_integrity.impactStatement}）`
    );
  }

  if (r) {
    lines.push("", "## 一、综合面试评价", "");
    if (r.code_review?.verdict_headline) {
      lines.push(`**核心结论**：${r.code_review.verdict_headline}`, "");
    }
    lines.push(r.summary || "暂无综合评价");

    const orderedKeys = [
      ...CORE_EVALUATION_DIMENSIONS.map((d) => d.key).filter((k) => k in (r.scores || {})),
      ...Object.keys(r.scores || {}).filter(
        (k) => !CORE_EVALUATION_DIMENSIONS.some((d) => d.key === k)
      ),
    ];
    if (orderedKeys.length > 0) {
      lines.push("", "## 二、80/20 四维 MECE 能力评估（BARS L1~L4）", "");
      for (const k of orderedKeys) {
        const v = r.scores[k];
        const meta = DIMENSION_META_MAP[k];
        const grade = scoreToBarsGrade(v);
        const note = r.code_review?.dimension_notes?.[k];
        const weightTag = meta ? ` [权重 ${meta.weight}%]` : "";
        lines.push(
          `- **${DIMENSION_LABEL_MAP[k] || k}**${weightTag}：${grade}（${v}/100）${note ? ` — ${note}` : ""}`
        );
      }
    }
    if (rv && rv.triggeredRedLines.length > 0) {
      lines.push("", "## 硬红线触发记录", "");
      for (const rl of rv.triggeredRedLines) lines.push(`- **${rl.title}**：${rl.detail}`);
    }

    if ((r.code_review?.highlights?.length || 0) > 0) {
      lines.push("", "## 三、核心优势与亮点", "");
      for (const h of r.code_review.highlights!) lines.push(`- ${h}`);
    }

    if ((r.code_review?.concerns?.length || 0) > 0) {
      lines.push("", "## 四、核心不足与风险", "");
      for (const c of r.code_review.concerns!) lines.push(`- ${c}`);
    }

    if ((r.code_review?.next_round_focus?.length || 0) > 0) {
      lines.push("", "## 五、建议二面 / 复核深挖方向", "");
      for (const q of r.code_review.next_round_focus!) lines.push(`- ${q}`);
    }

    if (r.red_flags.length > 0) {
      lines.push("", "## 风险提示", "");
      for (const rf of r.red_flags) lines.push(`- [${rf.severity.toUpperCase()}] ${rf.title}：${rf.detail}`);
    }
  }

  return lines.join("\n");
}

export function ReviewWorkbenchClient({ sessionId }: { sessionId: string }) {
  const [detail, setDetail] = useState<SessionDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [evidenceTab, setEvidenceTab] = useState<"video" | "snapshots" | "code" | "audit">("video");

  // Video player states
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activeSegmentIdx, setActiveSegmentIdx] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [lightboxSnap, setLightboxSnap] = useState<RecordingSnapshotRecord | null>(null);

  // Code browser states
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<{ content: string; truncated: boolean } | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);

  // Review action states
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

  // Auto-poll while background AI evaluation / ffmpeg processing is running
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

  // Default to code tab if no playable video exists on initial load
  useEffect(() => {
    if (!detail) return;
    const hasVideo = detail.segments.some((s) => s.status === "READY" && s.merged_key);
    const hasSnapshots = (detail.snapshots?.length ?? 0) > 0;
    const hasCode = detail.submissions.length > 0;
    if (!hasVideo && hasSnapshots) {
      setEvidenceTab("snapshots");
    } else if (!hasVideo && !hasSnapshots && hasCode) {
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
    setToast("已提交重新生成面试评价，正在后台运行并自动刷新...");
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
  const stMeta = SESSION_STATUS_META[s.status] || {
    label: s.status,
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  };
  const decMeta = DECISION_META[s.human_decision] || DECISION_META.PENDING;
  const recMeta = r ? RECOMMENDATION_META[r.recommendation] : null;
  const rubricVerdict = r?.code_review?.rubric_verdict;
  const targetLevelLabel =
    LEVEL_THRESHOLDS[s.target_level || "senior"]?.label || "高级工程师";
  const scoreValues = Object.values(r?.scores || {}).filter((v) => typeof v === "number");
  const avgScore =
    rubricVerdict?.weightedScore ??
    (scoreValues.length > 0
      ? Math.round(scoreValues.reduce((a, b) => a + b, 0) / scoreValues.length)
      : null);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 pb-24">
      {/* Top Header */}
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
                <h1 className="text-sm font-bold text-slate-900">
                  面试评价：{s.candidate_name}
                </h1>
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
              {copiedReport ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <ClipboardCopy className="h-3.5 w-3.5" />}
              {copiedReport ? "已复制面评 Markdown" : "复制完整面评"}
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

      {/* Main Layout: Primary Deliverable = Interview Evaluation (Left 7 cols) + Evidence Drawer (Right 5 cols) */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* LEFT PRIMARY COLUMN: Complete Structured Interview Evaluation Report */}
        <article className="space-y-5 lg:col-span-7">
          {isEvaluating && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-4 text-xs text-indigo-900">
              <div className="flex items-center gap-2.5">
                <RefreshCw className="h-4 w-4 animate-spin text-indigo-600" />
                <div>
                  <div className="font-bold">AI 正在深度分析代码与过程证据，生成正式面试评价...</div>
                  <div className="mt-0.5 text-indigo-700">
                    推理模型通常耗时 30~120 秒，页面每 3 秒自动刷新，无需手动刷新。
                  </div>
                </div>
              </div>
            </div>
          )}

          {r ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
              {/* Verdict Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-indigo-600">
                      <Sparkles className="h-3.5 w-3.5" />
                      技术一面面试评价报告
                    </span>
                    {recMeta && (
                      <span className={`rounded-full px-3 py-0.5 text-xs font-bold ${recMeta.badgeClass}`}>
                        {recMeta.label}
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {r.code_review?.verdict_headline || `${s.candidate_name} · ${s.problem.title}`}
                  </h2>
                  <div className="text-[11px] text-slate-400">
                    评审引擎：{r.model_info} · 更新于 {formatDateTime(r.updated_at)}
                  </div>
                </div>

                {avgScore !== null && (
                  <div className="flex items-stretch gap-2">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-center">
                      <div className="text-[11px] text-slate-500">
                        {rubricVerdict ? "80/20 加权总分" : "综合参考分"}
                      </div>
                      <div
                        className={`mt-0.5 text-2xl font-extrabold ${
                          avgScore >= 75
                            ? "text-emerald-600"
                            : avgScore >= 55
                              ? "text-amber-600"
                              : "text-rose-600"
                        }`}
                      >
                        {avgScore}
                        <span className="text-xs font-normal text-slate-400"> / 100</span>
                      </div>
                    </div>
                    {rubricVerdict && (
                      <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-[11px] text-slate-600">
                        <div>
                          根本能力 (80%)：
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
                    )}
                  </div>
                )}
              </div>

              {/* Factual Data Integrity & Confidence Banner */}
              {r.data_integrity?.confidence && (
                <div
                  className={`mt-5 rounded-xl border p-4 text-xs ${
                    r.data_integrity.confidence === "LOW"
                      ? "border-rose-200 bg-rose-50 text-rose-900"
                      : r.data_integrity.confidence === "MEDIUM"
                        ? "border-amber-200 bg-amber-50 text-amber-900"
                        : "border-emerald-200 bg-emerald-50 text-emerald-900"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      证据完整性与判断置信度：
                      {r.data_integrity.confidence === "HIGH"
                        ? "高（证据完整）"
                        : r.data_integrity.confidence === "MEDIUM"
                          ? "中（存在局部缺失，已降级融合）"
                          : "低（关键证据缺失，已实质影响判断）"}
                    </span>
                    <span className="font-mono text-[11px] font-normal">
                      录屏覆盖 {r.data_integrity.videoCoveragePct}% · 关键帧 {r.data_integrity.snapshotCount} 张 · 代码{" "}
                      {r.data_integrity.codeFileCount} 文件
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed">{r.data_integrity.impactStatement}</p>
                  {r.data_integrity.missingSignals?.length > 0 && (
                    <div className="mt-2 border-t border-current/15 pt-1.5 text-[11px] opacity-90">
                      缺失数据：{r.data_integrity.missingSignals.join("；")}
                    </div>
                  )}
                </div>
              )}

              {/* Executive Summary */}
              <div className="mt-5">
                <h3 className="text-xs font-bold tracking-wide text-slate-500">综合面评</h3>
                <p className="mt-2 rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">
                  {r.summary}
                </p>
              </div>

              {/* Hard Red-Lines & Level Gap Checks */}
              {rubricVerdict &&
                (rubricVerdict.triggeredRedLines.length > 0 ||
                  rubricVerdict.levelGapReasons.length > 0) && (
                  <div className="mt-5 space-y-2">
                    {rubricVerdict.triggeredRedLines.map((rl) => (
                      <div
                        key={rl.code}
                        className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900"
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                        <div>
                          <div className="font-bold">{rl.title}</div>
                          <div className="mt-0.5 opacity-90">{rl.detail}</div>
                        </div>
                      </div>
                    ))}
                    {rubricVerdict.levelGapReasons.length > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
                        <div className="font-semibold">
                          与【{targetLevelLabel}】过线门槛的差距：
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

              {/* 80/20 Four MECE Dimensions Assessment with BARS L1-L4 */}
              {Object.keys(r.scores || {}).length > 0 && (
                <div className="mt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold tracking-wide text-slate-500">
                      80/20 四维 MECE 能力评估（BARS L1~L4 行为锚定）
                    </h3>
                    <span className="text-[11px] text-slate-400">
                      根本思维 80%（D1 30% · D2 25% · D3 25%） / 工具执行 20%（D4）
                    </span>
                  </div>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                    {[
                      ...CORE_EVALUATION_DIMENSIONS.map((d) => d.key).filter(
                        (k) => k in (r.scores || {})
                      ),
                      ...Object.keys(r.scores || {}).filter(
                        (k) => !CORE_EVALUATION_DIMENSIONS.some((d) => d.key === k)
                      ),
                    ].map((key) => {
                      const val = r.scores[key];
                      const meta = DIMENSION_META_MAP[key];
                      const label = DIMENSION_LABEL_MAP[key] || key;
                      const grade = scoreToBarsGrade(val);
                      const note = r.code_review?.dimension_notes?.[key];
                      const barColor =
                        val >= 85
                          ? "bg-emerald-600"
                          : val >= 70
                            ? "bg-emerald-500"
                            : val >= 50
                              ? "bg-amber-500"
                              : "bg-rose-500";
                      const gradeBadgeCls =
                        grade === "L4"
                          ? "bg-emerald-100 text-emerald-800"
                          : grade === "L3"
                            ? "bg-emerald-50 text-emerald-700"
                            : grade === "L2"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-rose-100 text-rose-800";
                      return (
                        <div key={key} className="rounded-xl border border-slate-200 p-3.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900">{label}</span>
                              {meta && (
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    meta.layer === "fundamental"
                                      ? "bg-indigo-50 text-indigo-700"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {meta.weight}%
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${gradeBadgeCls}`}>
                                {grade}
                              </span>
                              <span className="font-mono font-bold text-slate-900">{val}</span>
                            </div>
                          </div>
                          {meta?.shortDesc && (
                            <div className="mt-1 text-[10px] text-slate-400">{meta.shortDesc}</div>
                          )}
                          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{ width: `${Math.max(2, Math.min(100, val))}%` }}
                            />
                          </div>
                          {note && <p className="mt-2 text-[11px] leading-relaxed text-slate-600">{note}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Strengths & Concerns side-by-side */}
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    优势与亮点
                  </h3>
                  {(r.code_review?.highlights?.length || 0) > 0 ? (
                    <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                      {r.code_review.highlights!.map((h, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">本次提交未观察到明显工程亮点。</p>
                  )}
                </div>

                <div className="rounded-xl border border-rose-200/80 bg-rose-50/30 p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                    <XCircle className="h-4 w-4 text-rose-600" />
                    核心不足与扣分依据
                  </h3>
                  {(r.code_review?.concerns?.length || 0) > 0 ? (
                    <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-slate-700">
                      {r.code_review.concerns!.map((c, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-400">暂未发现明显扣分问题。</p>
                  )}
                </div>
              </div>

              {/* Clickable Evidence Code File Links */}
              {(r.code_review?.referenced_files?.length || 0) > 0 && latestSubmission && (
                <div className="mt-5">
                  <h3 className="text-xs font-bold tracking-wide text-slate-500">
                    面评引用的关键代码文件（点击直接查看源码）
                  </h3>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {r.code_review.referenced_files!.map((filePath) => (
                      <button
                        key={filePath}
                        type="button"
                        onClick={() => openCodeFile(latestSubmission.id, filePath)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/60 px-2.5 py-1 font-mono text-[11px] font-medium text-indigo-800 transition hover:bg-indigo-100"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        {filePath}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Suggested Next Round Focus */}
              {(r.code_review?.next_round_focus?.length || 0) > 0 && (
                <div className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                    <Compass className="h-4 w-4 text-indigo-600" />
                    给二面面试官 / 人工复核的建议追问方向
                  </h3>
                  <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-700">
                    {r.code_review.next_round_focus!.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Checklist Verification */}
              {r.checklist.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-xs font-bold tracking-wide text-slate-500">验收演示清单核对</h3>
                  <div className="mt-2.5 space-y-2">
                    {r.checklist.map((item) => {
                      const st = CHECKLIST_STATUS_LABELS[item.status] || CHECKLIST_STATUS_LABELS.UNVERIFIED;
                      return (
                        <div key={item.id} className="rounded-xl border border-slate-200 p-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">{item.label}</span>
                            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${st.cls}`}>
                              {st.text}
                            </span>
                          </div>
                          {item.note && <p className="mt-1 text-[11px] text-slate-500">{item.note}</p>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Red Flags */}
              {r.red_flags.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-xs font-bold tracking-wide text-slate-500">风险警示</h3>
                  <div className="mt-2 space-y-2">
                    {r.red_flags.map((rf, i) => (
                      <div
                        key={`${rf.code}-${i}`}
                        className={`flex items-start gap-2 rounded-xl border p-3 text-xs ${
                          rf.severity === "high"
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : rf.severity === "medium"
                              ? "border-amber-200 bg-amber-50 text-amber-900"
                              : "border-slate-200 bg-slate-50 text-slate-700"
                        }`}
                      >
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-semibold">{rf.title}</div>
                          <div className="mt-0.5 opacity-90">{rf.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-xs">
              候选人尚未完成交卷，交卷后系统将自动在此生成完整《技术一面面试评价报告》。
            </div>
          )}
        </article>

        {/* RIGHT SECONDARY COLUMN: Supporting Evidence Workspace */}
        <aside className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
          <div className="flex flex-wrap border-b border-slate-200 px-3 pt-3">
            {[
              { id: "video" as const, label: `录屏 (${playableSegments.length})`, icon: Film },
              { id: "snapshots" as const, label: `关键帧 (${detail.snapshots?.length ?? 0})`, icon: Camera },
              { id: "code" as const, label: `代码 (${latestSubmission?.file_count ?? 0})`, icon: Code2 },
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
                              playbackRate === rate ? "bg-white text-slate-900" : "bg-slate-800 text-slate-300"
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

            {evidenceTab === "code" && (
              <div className="space-y-4">
                {latestSubmission ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">{latestSubmission.filename}</div>
                        <div className="text-[11px] text-slate-500">
                          {latestSubmission.file_count} 文件 · {formatBytes(latestSubmission.size_bytes)}
                        </div>
                      </div>
                      <a
                        href={`/api/admin/sessions/${s.id}/submissions/${latestSubmission.id}/file?download=1`}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        下载原 Zip
                      </a>
                    </div>

                    {latestSubmission.candidate_notes && (
                      <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-slate-700">
                        <div className="font-semibold text-indigo-900">候选人提交备注</div>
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

            {evidenceTab === "audit" && (
              <div className="space-y-4 text-xs">
                <div>
                  <h3 className="font-bold text-slate-900">录屏分段明细</h3>
                  <div className="mt-2 space-y-2">
                    {detail.segments.map((seg) => (
                      <div key={seg.id} className="rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center justify-between font-semibold text-slate-800">
                          <span>分段 #{seg.seq}</span>
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px]">{seg.status}</span>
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
              placeholder="补充你的最终评语（将同步写入一键复制的完整面评）..."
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
