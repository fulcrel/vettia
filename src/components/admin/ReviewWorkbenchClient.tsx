"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  Clock,
  Code2,
  Compass,
  Download,
  FileCode2,
  Film,
  FolderArchive,
  Info,
  MoreHorizontal,
  RefreshCw,
  Search,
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
  type CoreDimensionKey,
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

type PrimaryView = "report" | "evidence" | "context";
type EvidenceSubTab = "code" | "video" | "snapshots";

const RED_LINE_SHORT_LABELS: Record<string, string> = {
  R1: "R1 交付偏题/无效",
  R2: "R2 根本能力失守",
  R3: "R3 合规/诚信风险",
  R4: "R4 关键证据缺失",
};

function getDimensionThreshold(level: TargetLevel, key: CoreDimensionKey): number {
  const cfg = LEVEL_THRESHOLDS[level] || LEVEL_THRESHOLDS.senior;
  if (key === "thinking_logic") return cfg.minD1;
  if (key === "architecture_design") return cfg.minD2;
  return cfg.minD3;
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
        lines.push(
          `- **${d.code}. ${d.label}（权重 ${d.weight}%）**：${grade}（${val}/100）${note ? ` — ${note}` : ""}`
        );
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

  const [primaryView, setPrimaryView] = useState<PrimaryView>("report");
  const [evidenceSubTab, setEvidenceSubTab] = useState<EvidenceSubTab>("code");
  const [showVerdictDetails, setShowVerdictDetails] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  // Slide-over quick code preview drawer (triggered from Report view)
  const [codeDrawerOpen, setCodeDrawerOpen] = useState(false);
  const [fileQuery, setFileQuery] = useState("");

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

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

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

  const playableSegments = useMemo(
    () => (detail?.segments || []).filter((s) => s.status === "READY" && s.merged_key),
    [detail?.segments]
  );
  const currentSegment = playableSegments[activeSegmentIdx] || null;
  const latestSubmission = detail?.submissions[0] || null;

  useEffect(() => {
    if (!detail) return;
    const hasCode = Boolean(detail.submissions[0]?.files?.length);
    const hasVideo = detail.segments.some((s) => s.status === "READY" && s.merged_key);
    const hasSnapshots = (detail.snapshots?.length ?? 0) > 0;
    if (hasCode) {
      setEvidenceSubTab("code");
    } else if (hasVideo) {
      setEvidenceSubTab("video");
    } else if (hasSnapshots) {
      setEvidenceSubTab("snapshots");
    }
  }, [detail?.session.id]);

  const fetchCodeFile = useCallback(
    async (submissionId: string, filePath: string) => {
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
    },
    [sessionId]
  );

  const openCodeInDrawer = async (submissionId: string, filePath: string) => {
    setCodeDrawerOpen(true);
    await fetchCodeFile(submissionId, filePath);
  };

  const openCodeInWorkbench = async (submissionId: string, filePath: string) => {
    setCodeDrawerOpen(false);
    setPrimaryView("evidence");
    setEvidenceSubTab("code");
    await fetchCodeFile(submissionId, filePath);
  };

  // Auto-select a sensible default file when opening the full-width Code workbench
  useEffect(() => {
    if (
      primaryView === "evidence" &&
      evidenceSubTab === "code" &&
      latestSubmission &&
      !selectedFilePath &&
      latestSubmission.files.length > 0
    ) {
      const referenced = detail?.report?.code_review?.referenced_files || [];
      const firstRef = referenced.find((p) => latestSubmission.files.some((f) => f.path === p));
      const readme = latestSubmission.files.find((f) => /(^|\/)readme\.md$/i.test(f.path));
      const firstText = latestSubmission.files.find((f) => f.isText);
      const pick = firstRef || readme?.path || firstText?.path || latestSubmission.files[0].path;
      void fetchCodeFile(latestSubmission.id, pick);
    }
  }, [primaryView, evidenceSubTab, latestSubmission, selectedFilePath, detail, fetchCodeFile]);

  const seekToGlobalOffset = (offsetMs: number) => {
    setPrimaryView("evidence");
    setEvidenceSubTab("video");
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
        setTimeout(() => setToast(null), 3000);
        await loadDetail(true);
      }
    } finally {
      setSavingReview(false);
    }
  };

  const handleReEvaluate = async () => {
    setToast("已触发重新生成面评，后台分析完成后自动刷新");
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
    setMoreMenuOpen(false);
    if (!confirm("确认永久销毁本场次的所有录屏文件、截图与代码包？该操作不可恢复。")) return;
    const res = await fetch(`/api/admin/sessions/${sessionId}/media`, { method: "DELETE" });
    if (res.ok) {
      setToast("本场次媒体文件已彻底销毁");
      setTimeout(() => setToast(null), 3000);
      await loadDetail(true);
    }
  };

  const filteredFiles = useMemo(() => {
    const files = latestSubmission?.files || [];
    const q = fileQuery.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [latestSubmission?.files, fileQuery]);

  const referencedSet = useMemo(
    () => new Set(detail?.report?.code_review?.referenced_files || []),
    [detail?.report?.code_review?.referenced_files]
  );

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
  const targetLevel: TargetLevel = s.target_level || "senior";
  const levelCfg = LEVEL_THRESHOLDS[targetLevel] || LEVEL_THRESHOLDS.senior;
  const hasAiEvaluation = Boolean(r && r.mode === "AI_FULL" && Object.keys(r.scores || {}).length > 0);
  const rubricVerdict = r?.code_review?.rubric_verdict;
  const deliverables = r?.code_review?.deliverables;
  const stMeta = SESSION_STATUS_META[s.status] || {
    label: s.status,
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  };
  const decMeta = DECISION_META[s.human_decision] || DECISION_META.PENDING;
  const recMeta = r ? RECOMMENDATION_META[r.recommendation] : null;
  const integrity = r?.data_integrity;
  const redLines = rubricVerdict?.triggeredRedLines || [];
  const gapReasons = rubricVerdict?.levelGapReasons || [];
  const snapshotCount = detail.snapshots?.length ?? 0;

  const heroAccentClass = !hasAiEvaluation
    ? "border-t-slate-300"
    : r?.recommendation === "STRONG_YES" || r?.recommendation === "YES"
      ? "border-t-emerald-500"
      : r?.recommendation === "NEEDS_REVIEW"
        ? "border-t-amber-500"
        : "border-t-rose-500";

  const confidenceBadgeClass =
    integrity?.confidence === "HIGH"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : integrity?.confidence === "MEDIUM"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-rose-50 text-rose-700 border-rose-200";

  const evidenceSummaryLabel = [
    latestSubmission ? `${latestSubmission.file_count} 文件` : "无代码",
    playableSegments.length > 0
      ? `${formatOffsetMs(integrity?.recordedVideoMs || 0)} 录屏`
      : snapshotCount > 0
        ? `${snapshotCount} 关键帧`
        : "无录屏",
  ].join(" · ");

  return (
    <div className="flex min-h-screen flex-col bg-slate-50/90 pb-24">
      {/* Top Sticky Header + Primary Navigation */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
          {/* Row 1: Candidate Identity & Primary Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/admin"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                返回
              </Link>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base font-bold tracking-tight text-slate-900">
                    {s.candidate_name}
                  </h1>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                    {levelCfg.label}
                  </span>
                  {s.candidate_role && (
                    <span className="text-xs text-slate-500">{s.candidate_role}</span>
                  )}
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${decMeta.badgeClass}`}
                  >
                    {decMeta.label}
                  </span>
                  {s.status !== "COMPLETED" && (
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${stMeta.badgeClass}`}
                    >
                      {stMeta.label}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-slate-500">
                  题目：{s.problem.title}
                  {s.started_at && (
                    <>
                      {" "}
                      · {formatDateTime(s.started_at)}
                      {s.submitted_at ? ` ~ ${formatDateTime(s.submitted_at)}` : ""}
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {toast && (
                <span className="hidden rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 sm:inline-block">
                  {toast}
                </span>
              )}
              <button
                type="button"
                onClick={handleCopyMarkdownReport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                {copiedReport ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <ClipboardCopy className="h-3.5 w-3.5" />
                )}
                {copiedReport ? "已复制面评" : "复制正式面评"}
              </button>
              <button
                type="button"
                onClick={handleReEvaluate}
                disabled={isEvaluating}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isEvaluating ? "animate-spin text-indigo-600" : ""}`} />
                重新生成
              </button>

              {/* Overflow Menu for secondary / destructive actions */}
              <div className="relative" ref={moreMenuRef}>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  aria-label="更多操作"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
                {moreMenuOpen && (
                  <div className="absolute right-0 mt-1.5 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                    {latestSubmission && (
                      <a
                        href={`/api/admin/sessions/${s.id}/submissions/${latestSubmission.id}/file?download=1`}
                        onClick={() => setMoreMenuOpen(false)}
                        className="flex items-center gap-2 px-3.5 py-2 text-xs text-slate-700 hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5 text-slate-500" />
                        下载交付代码包
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setPrimaryView("context");
                      }}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                    >
                      <BookOpen className="h-3.5 w-3.5 text-slate-500" />
                      查看题目与审计日志
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={handlePurgeMedia}
                      className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      销毁本场媒体文件
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Top-Level View Switcher */}
          <nav className="-mb-px flex items-center gap-6 overflow-x-auto">
            <button
              type="button"
              onClick={() => setPrimaryView("report")}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition ${
                primaryView === "report"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              面试评价报告
            </button>

            <button
              type="button"
              onClick={() => setPrimaryView("evidence")}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 py-2.5 text-xs font-semibold transition ${
                primaryView === "evidence"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <FolderArchive className="h-3.5 w-3.5" />
              交付代码与录屏
              <span className="rounded-full bg-slate-100 px-2 py-0.5 font-normal text-[11px] text-slate-600">
                {evidenceSummaryLabel}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPrimaryView("context")}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition ${
                primaryView === "context"
                  ? "border-slate-900 text-slate-900"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              题目与审计
            </button>
          </nav>
        </div>
      </header>

      {/* Active Evaluation / Error Status Banners (Only shown when running or errored) */}
      {(isEvaluating || r?.error_message) && (
        <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
          {isEvaluating && (
            <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs text-indigo-950">
              <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-indigo-600" />
              <span>
                <strong>AI 正在按 40/40/20 三维正交标准撰写正式面试评价...</strong>
                （完成后自动刷新）
              </span>
            </div>
          )}
          {r?.error_message && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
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
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1: FOCUSED INTERVIEW EVALUATION REPORT (Centered max-w-5xl)      */}
      {/* ===================================================================== */}
      {primaryView === "report" && (
        <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          {/* SECTION 1: Decision Hero Card (Verdict + Score + Red-Line Chips + Summary) */}
          <section
            className={`overflow-hidden rounded-2xl border border-slate-200 border-t-4 bg-white shadow-xs ${heroAccentClass}`}
          >
            <div className="p-6 sm:p-7">
              <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {hasAiEvaluation && recMeta ? (
                      <span className={`rounded-full px-3 py-0.5 text-xs font-bold ${recMeta.badgeClass}`}>
                        {recMeta.label}
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-600">
                        待生成 AI 面评
                      </span>
                    )}

                    {rubricVerdict && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          rubricVerdict.levelPassed
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-rose-200 bg-rose-50 text-rose-700"
                        }`}
                      >
                        {levelCfg.label} · {rubricVerdict.levelPassed ? "达标" : "未达门槛"}
                      </span>
                    )}

                    {integrity && (
                      <button
                        type="button"
                        onClick={() => setShowVerdictDetails((v) => !v)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition hover:opacity-80 ${confidenceBadgeClass}`}
                        title={integrity.impactStatement}
                      >
                        <Info className="h-3 w-3" />
                        置信度 {integrity.confidence}
                      </button>
                    )}
                  </div>

                  <h2 className="text-lg font-bold leading-snug text-slate-900 sm:text-xl">
                    {hasAiEvaluation
                      ? r?.code_review?.verdict_headline || `${s.candidate_name} · 一面能力评估`
                      : "等待生成 AI 面试评价"}
                  </h2>

                  {/* Compact Red-Line Chips Row */}
                  {redLines.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {redLines.map((rl) => (
                        <span
                          key={rl.code}
                          title={rl.detail}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                        >
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          {RED_LINE_SHORT_LABELS[rl.code] || rl.title}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Single concise confidence notice when LOW (never hidden, never noisy) */}
                  {integrity && integrity.impactedJudgment && (
                    <p className="text-xs leading-relaxed text-amber-800">
                      <span className="font-semibold">评估前提：</span>
                      {integrity.impactStatement}
                    </p>
                  )}
                </div>

                {/* Compact Score KPI Cluster */}
                {rubricVerdict && (
                  <div className="flex shrink-0 items-center gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-5 py-3.5 sm:flex-col sm:items-end sm:gap-1.5">
                    <div className="flex items-baseline gap-1">
                      <span
                        className={`text-3xl font-extrabold tracking-tight ${
                          rubricVerdict.weightedScore >= levelCfg.minWeightedTotal
                            ? "text-emerald-600"
                            : rubricVerdict.weightedScore >= 55
                              ? "text-amber-600"
                              : "text-rose-600"
                        }`}
                      >
                        {rubricVerdict.weightedScore}
                      </span>
                      <span className="text-xs font-medium text-slate-400">
                        / 100（门槛 {levelCfg.minWeightedTotal}）
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-slate-600">
                      <span>
                        根本思维 <strong className="font-mono text-slate-900">{rubricVerdict.fundamentalScore}</strong>
                      </span>
                      <span className="text-slate-300">|</span>
                      <span>
                        AI 协同 <strong className="font-mono text-slate-900">{rubricVerdict.craftScore}</strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Collapsible Red-Line & Level Gap Details (clean first screen, full traceability on click) */}
              {(redLines.length > 0 || gapReasons.length > 0) && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowVerdictDetails((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition hover:text-slate-900"
                  >
                    {showVerdictDetails ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                    {showVerdictDetails ? "收起" : "展开"}红线与职级门槛判定明细（
                    {redLines.length > 0 ? `${redLines.length} 项红线` : ""}
                    {redLines.length > 0 && gapReasons.length > 0 ? " · " : ""}
                    {gapReasons.length > 0 ? `${gapReasons.length} 项门槛差距` : ""}）
                  </button>

                  {showVerdictDetails && (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {redLines.length > 0 && (
                        <div className="rounded-xl border border-rose-200/80 bg-rose-50/50 p-3.5">
                          <div className="text-xs font-bold text-rose-900">触发的硬红线</div>
                          <ul className="mt-2 space-y-2 text-xs text-rose-900/90">
                            {redLines.map((rl) => (
                              <li key={rl.code}>
                                <span className="font-semibold">{rl.title}：</span>
                                <span className="text-rose-800/90">{rl.detail}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {gapReasons.length > 0 && (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                          <div className="text-xs font-bold text-slate-900">
                            与【{levelCfg.label}】门槛的差距
                          </div>
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
                            {gapReasons.map((reason, idx) => (
                              <li key={idx}>{reason}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Integrated Executive Summary */}
              <div className="mt-5 border-t border-slate-100 pt-5">
                <div className="text-xs font-bold tracking-wide text-slate-500">综合面评</div>
                {hasAiEvaluation && r?.summary ? (
                  <p className="mt-2 text-sm leading-7 text-slate-800">{r.summary}</p>
                ) : (
                  <div className="mt-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
                    {r?.error_message
                      ? "本次 AI 面评生成未完成，系统未伪造占位评价。请点击右上角“重新生成”重试。"
                      : "尚未生成 AI 面试评价。请确认“AI 模型设置”已配置并点击右上角“重新生成”。"}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* SECTION 2: 40/40/20 Three Orthogonal Dimensions (Full-Width Horizontal Rows) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">三维正交能力评估</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  80% 人的根本能力（思维 40% + 架构设计 40%）· 20% AI 协同与落地验证 · BARS L1–L4
                </p>
              </div>
              <div className="text-[11px] text-slate-500">
                {levelCfg.label}门槛线：D1 ≥ {levelCfg.minD1} · D2 ≥ {levelCfg.minD2} · D3 ≥{" "}
                {levelCfg.minD3}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {CORE_EVALUATION_DIMENSIONS.map((dim) => {
                const val = hasAiEvaluation ? r?.scores?.[dim.key] : undefined;
                const hasVal = typeof val === "number";
                const grade = hasVal ? scoreToBarsGrade(val) : null;
                const threshold = getDimensionThreshold(targetLevel, dim.key);
                const passedDim = hasVal ? val >= threshold : false;
                const note = hasAiEvaluation ? r?.code_review?.dimension_notes?.[dim.key] : undefined;

                const barColor = !hasVal
                  ? "bg-slate-200"
                  : val >= 85
                    ? "bg-emerald-600"
                    : val >= threshold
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
                  <div
                    key={dim.key}
                    className="grid gap-4 py-5 first:pt-5 last:pb-1 md:grid-cols-12 md:items-start"
                  >
                    {/* Left: Dimension Meta + Score Bar with Threshold Marker */}
                    <div className="space-y-2 md:col-span-5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            {dim.code}. {dim.label}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              dim.layer === "fundamental"
                                ? "bg-indigo-50 text-indigo-700"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {dim.weight}%
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${gradeCls}`}>
                            {grade || "待评"}
                          </span>
                          <span className="font-mono text-sm font-bold text-slate-900">
                            {hasVal ? val : "—"}
                          </span>
                        </div>
                      </div>

                      <p className="text-[11px] leading-relaxed text-slate-500">{dim.shortDesc}</p>

                      {/* Progress Bar with Visible Target-Level Threshold Tick */}
                      <div className="pt-1">
                        <div className="relative h-2 w-full rounded-full bg-slate-100">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: hasVal ? `${Math.max(val > 0 ? 3 : 0, Math.min(100, val))}%` : "0%" }}
                          />
                          {/* Threshold marker tick */}
                          <div
                            className="absolute -top-0.5 h-3 w-0.5 bg-slate-500"
                            style={{ left: `${threshold}%` }}
                            title={`${levelCfg.label}门槛线：${threshold} 分`}
                          />
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                          <span>
                            {hasVal
                              ? passedDim
                                ? `已达${levelCfg.label}门槛（≥${threshold}）`
                                : `距${levelCfg.label}门槛差 ${threshold - val} 分`
                              : `${levelCfg.label}门槛 ≥ ${threshold}`}
                          </span>
                          <span className="font-mono">门槛 {threshold}</span>
                        </div>
                      </div>
                    </div>

                    {/* Right: Breathable Full Evaluation Commentary */}
                    <div className="md:col-span-7 md:border-l md:border-slate-100 md:pl-6">
                      <p className="text-[13px] leading-7 text-slate-700">
                        {note || (hasVal ? "暂无文字展开。" : "待 AI 生成该维度的具体能力评语。")}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasAiEvaluation &&
              Object.keys(r?.scores || {}).some((k) => !DIMENSION_META_MAP[k]) && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                  历史旧版维度分：
                  {Object.entries(r?.scores || {})
                    .filter(([k]) => !DIMENSION_META_MAP[k])
                    .map(([k, v]) => `${DIMENSION_LABEL_MAP[k] || k}: ${v}`)
                    .join(" · ")}
                  （点击右上角“重新生成”即可升级为新版 40/40/20 三维标准）
                </div>
              )}
          </section>

          {/* SECTION 3: HL & LL (Strictly Candidate Capability Evaluation) */}
          <section className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-200/80 bg-white p-6 shadow-xs">
              <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-950">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                HL · 候选人亮点评价
              </h3>
              {hasAiEvaluation ? (
                (r?.code_review?.highlights?.length || 0) > 0 ? (
                  <ul className="mt-3.5 space-y-2.5 text-[13px] leading-relaxed text-slate-700">
                    {r!.code_review.highlights!.map((h, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3.5 text-xs text-slate-500">
                    本次面试未观察到明显的思维或工程能力亮点。
                  </p>
                )
              ) : (
                <p className="mt-3.5 text-xs text-slate-400">待生成对候选人的能力亮点评价。</p>
              )}
            </div>

            <div className="rounded-2xl border border-rose-200/80 bg-white p-6 shadow-xs">
              <h3 className="flex items-center gap-2 text-sm font-bold text-rose-950">
                <XCircle className="h-4 w-4 text-rose-600" />
                LL · 短板与风险评价
              </h3>
              {hasAiEvaluation ? (
                (r?.code_review?.concerns?.length || 0) > 0 ? (
                  <ul className="mt-3.5 space-y-2.5 text-[13px] leading-relaxed text-slate-700">
                    {r!.code_review.concerns!.map((c, i) => (
                      <li key={i} className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3.5 text-xs text-slate-500">未发现明显能力短板。</p>
                )
              ) : (
                <p className="mt-3.5 text-xs text-slate-400">待生成对候选人的能力短板评价。</p>
              )}
            </div>
          </section>

          {/* SECTION 4: Next-Round Focus & Quick Code References */}
          {hasAiEvaluation &&
            ((r?.code_review?.next_round_focus?.length || 0) > 0 ||
              ((r?.code_review?.referenced_files?.length || 0) > 0 && latestSubmission)) && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                {(r?.code_review?.next_round_focus?.length || 0) > 0 && (
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Compass className="h-4 w-4 text-indigo-600" />
                      给二面面试官的建议深挖方向
                    </h3>
                    <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed text-slate-700">
                      {r!.code_review.next_round_focus!.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ol>
                  </div>
                )}

                {(r?.code_review?.referenced_files?.length || 0) > 0 && latestSubmission && (
                  <div
                    className={
                      (r?.code_review?.next_round_focus?.length || 0) > 0
                        ? "mt-5 border-t border-slate-100 pt-5"
                        : ""
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-600">
                        面评引用的关键代码依据（点击快速预览源码）
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPrimaryView("evidence");
                          setEvidenceSubTab("code");
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800"
                      >
                        进入完整代码与录屏工作台
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {r!.code_review.referenced_files!.map((filePath) => (
                        <button
                          key={filePath}
                          type="button"
                          onClick={() => openCodeInDrawer(latestSubmission.id, filePath)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-1.5 font-mono text-xs text-indigo-800 transition hover:bg-indigo-100"
                        >
                          <FileCode2 className="h-3.5 w-3.5" />
                          {filePath}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

          {/* Subtle Report Footer Metadata (system/delivery facts strictly separated from evaluation) */}
          <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {r?.model_info && <span>模型：{r.model_info.split(" (")[0]}</span>}
              {r?.updated_at && <span>更新于 {formatDateTime(r.updated_at)}</span>}
              <span>
                交付物：{latestSubmission ? `${latestSubmission.filename}（${latestSubmission.file_count} 文件）` : "无代码包"} · 录屏 {playableSegments.length} 段 · 关键帧 {snapshotCount} 张
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPrimaryView("evidence")}
              className="font-medium text-slate-500 hover:text-slate-800"
            >
              查看原始交付与录屏 →
            </button>
          </footer>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: FULL-WIDTH DELIVERABLES & EVIDENCE WORKBENCH (max-w-[1440px]) */}
      {/* ===================================================================== */}
      {primaryView === "evidence" && (
        <main className="mx-auto w-full max-w-[1440px] flex-1 space-y-4 px-4 py-5 sm:px-6">
          {/* Compact Single-Row Deliverables Fact Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <div>
                <span className="text-slate-400">交付代码包：</span>
                <span className="font-semibold text-slate-900">
                  {latestSubmission ? latestSubmission.filename : "未上传"}
                </span>
                {latestSubmission && (
                  <span className="ml-2 text-slate-500">
                    {latestSubmission.file_count} 文件 · {formatBytes(latestSubmission.size_bytes)}
                    {deliverables?.hasReadme ? " · 含 README" : ""}
                    {deliverables?.hasTests ? " · 含测试" : ""}
                  </span>
                )}
              </div>

              <div>
                <span className="text-slate-400">过程记录：</span>
                <span className="font-semibold text-slate-900">
                  {playableSegments.length > 0
                    ? `${playableSegments.length} 段录屏 (${formatOffsetMs(integrity?.recordedVideoMs || 0)})`
                    : "无有效主视频"}
                </span>
                <span className="ml-2 text-slate-500">
                  · 关键帧 {snapshotCount} 张 · {s.has_microphone ? "含麦克风" : "无麦克风"}
                </span>
              </div>

              {deliverables && deliverables.languageBreakdown.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {deliverables.languageBreakdown.slice(0, 6).map((l) => (
                    <span
                      key={l.language}
                      className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                    >
                      {l.language} ({l.count})
                    </span>
                  ))}
                </div>
              )}
            </div>

            {latestSubmission && (
              <a
                href={`/api/admin/sessions/${s.id}/submissions/${latestSubmission.id}/file?download=1`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" />
                下载代码包
              </a>
            )}
          </div>

          {/* Sub-Tab Panel */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 pt-3">
              {[
                { id: "code" as const, label: `代码浏览器 (${latestSubmission?.file_count ?? 0})`, icon: Code2 },
                { id: "video" as const, label: `录屏回放 (${playableSegments.length})`, icon: Film },
                { id: "snapshots" as const, label: `过程关键帧 (${snapshotCount})`, icon: Camera },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEvidenceSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2.5 text-xs font-semibold transition ${
                    evidenceSubTab === tab.id
                      ? "border-indigo-600 text-indigo-600"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <tab.icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Sub-Tab 1: Full-Width 2-Pane Code Browser */}
            {evidenceSubTab === "code" && (
              <div className="p-4">
                {latestSubmission ? (
                  <div className="grid gap-4 lg:grid-cols-12">
                    {/* Left File Tree (320px / 4 cols) */}
                    <div className="flex flex-col space-y-3 lg:col-span-4 xl:col-span-3">
                      {latestSubmission.candidate_notes && (
                        <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 text-xs text-slate-700">
                          <div className="font-semibold text-indigo-900">候选人自述备注</div>
                          <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                            {latestSubmission.candidate_notes}
                          </p>
                        </div>
                      )}

                      <div className="relative">
                        <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400" />
                        <input
                          type="text"
                          value={fileQuery}
                          onChange={(e) => setFileQuery(e.target.value)}
                          placeholder={`过滤 ${latestSubmission.files.length} 个文件...`}
                          className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs focus:border-indigo-500 focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div className="max-h-[600px] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                        {filteredFiles.map((f) => {
                          const isReferenced = referencedSet.has(f.path);
                          return (
                            <button
                              key={f.path}
                              type="button"
                              onClick={() => fetchCodeFile(latestSubmission.id, f.path)}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition ${
                                selectedFilePath === f.path
                                  ? "bg-indigo-50 font-semibold text-indigo-700"
                                  : "text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-1.5 font-mono text-[11px]">
                                <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                <span className="truncate">{f.path}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1.5">
                                {isReferenced && (
                                  <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                                    引用
                                  </span>
                                )}
                                <span className="text-[10px] text-slate-400">{formatBytes(f.size)}</span>
                              </span>
                            </button>
                          );
                        })}
                        {filteredFiles.length === 0 && (
                          <div className="py-6 text-center text-xs text-slate-400">无匹配文件</div>
                        )}
                      </div>
                    </div>

                    {/* Right Full-Width Code Viewer (8-9 cols) */}
                    <div className="lg:col-span-8 xl:col-span-9">
                      {selectedFilePath ? (
                        <div className="overflow-hidden rounded-xl border border-slate-200">
                          <div className="flex items-center justify-between bg-slate-900 px-4 py-2.5 font-mono text-xs text-slate-200">
                            <span className="truncate">{selectedFilePath}</span>
                            {fileContent?.truncated && (
                              <span className="ml-2 shrink-0 rounded bg-amber-500/20 px-2 py-0.5 text-[11px] text-amber-300">
                                大文件已截断
                              </span>
                            )}
                          </div>
                          <pre className="max-h-[640px] min-h-[420px] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                            {loadingFile ? "加载中..." : fileContent?.content || ""}
                          </pre>
                        </div>
                      ) : (
                        <div className="flex min-h-[420px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                          请在左侧选择要查阅的源码文件
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="py-12 text-center text-xs text-slate-400">候选人未上传代码压缩包。</p>
                )}
              </div>
            )}

            {/* Sub-Tab 2: Wide Video Player + Timeline */}
            {evidenceSubTab === "video" && (
              <div className="grid gap-5 p-4 lg:grid-cols-12">
                <div className="lg:col-span-8">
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
                      <div className="flex aspect-video flex-col items-center justify-center gap-2 p-6 text-center text-slate-400">
                        <Film className="h-8 w-8" />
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
                </div>

                <div className="lg:col-span-4">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Clock className="h-3.5 w-3.5 text-indigo-600" />
                    时间轴锚点（点击跳秒）
                  </h3>
                  {(r?.timeline?.length || 0) > 0 ? (
                    <div className="mt-2.5 max-h-[520px] space-y-2 overflow-y-auto pr-1">
                      {r!.timeline.map((bm, idx) => (
                        <button
                          key={`${bm.offset_ms}-${idx}`}
                          type="button"
                          onClick={() => seekToGlobalOffset(bm.offset_ms)}
                          className="flex w-full items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40"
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
                  ) : (
                    <p className="mt-3 text-xs text-slate-400">暂无时间轴锚点记录。</p>
                  )}
                </div>
              </div>
            )}

            {/* Sub-Tab 3: 4-Column High-Res Snapshot Gallery */}
            {evidenceSubTab === "snapshots" && (
              <div className="p-4">
                {snapshotCount > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
                        <div className="flex items-center justify-between bg-white px-2.5 py-1.5 text-[11px]">
                          <span className="font-mono font-semibold text-slate-800">
                            {formatOffsetMs(snap.offset_ms)}
                          </span>
                          <span className="text-slate-400">{formatBytes(snap.size_bytes)}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="py-12 text-center text-xs text-slate-400">
                    暂无过程关键帧截图（新场次每 30 秒自动捕获并独立落盘）。
                  </p>
                )}
              </div>
            )}
          </div>
        </main>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: PROBLEM SNAPSHOT & AUDIT LOG (Centered max-w-5xl)             */}
      {/* ===================================================================== */}
      {primaryView === "context" && (
        <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6">
          {/* Problem Snapshot */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">本场面试题目：{s.problem.title}</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  限时 {s.duration_minutes} 分钟 · 目标职级：{levelCfg.label}（{levelCfg.subtitle}）
                </p>
              </div>
            </div>

            {s.problem.description_md && (
              <div className="mt-4">
                <div className="text-xs font-semibold text-slate-500">候选人可见题面</div>
                <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-50 p-4 font-sans text-xs leading-relaxed text-slate-700">
                  {s.problem.description_md}
                </pre>
              </div>
            )}

            {s.problem.hidden_rubric && (
              <div className="mt-4">
                <div className="text-xs font-semibold text-indigo-700">面试官评分暗标（仅内部可见）</div>
                <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-indigo-100 bg-indigo-50/40 p-4 font-sans text-xs leading-relaxed text-slate-700">
                  {s.problem.hidden_rubric}
                </pre>
              </div>
            )}
          </section>

          {/* Data Integrity & Recording Segments */}
          <section className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">录屏分段明细</h3>
              {detail.segments.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {detail.segments.map((seg) => (
                    <div key={seg.id} className="rounded-xl border border-slate-200 p-3 text-xs">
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
              ) : (
                <p className="mt-3 text-xs text-slate-400">暂无录屏分段记录。</p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900">安全审计轨迹</h3>
              {detail.audits.length > 0 ? (
                <div className="mt-3 max-h-80 space-y-1.5 overflow-y-auto pr-1">
                  {detail.audits.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-600"
                    >
                      <span className="font-semibold text-slate-900">{a.action}</span>
                      <span className="shrink-0 text-slate-400">{formatDateTime(a.created_at)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-400">暂无审计轨迹。</p>
              )}
            </div>
          </section>
        </main>
      )}

      {/* ===================================================================== */}
      {/* RIGHT SLIDE-OVER QUICK CODE PREVIEW DRAWER (From Report Citations)    */}
      {/* ===================================================================== */}
      {codeDrawerOpen && selectedFilePath && latestSubmission && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-[1px]"
          onClick={() => setCodeDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-3xl flex-col bg-slate-950 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2 font-mono text-xs text-slate-200">
                <FileCode2 className="h-4 w-4 shrink-0 text-indigo-400" />
                <span className="truncate">{selectedFilePath}</span>
                {fileContent?.truncated && (
                  <span className="shrink-0 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                    已截断
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCodeInWorkbench(latestSubmission.id, selectedFilePath)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20"
                >
                  全宽浏览
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCodeDrawerOpen(false)}
                  aria-label="关闭代码预览"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
              {loadingFile ? "加载中..." : fileContent?.content || ""}
            </pre>
          </div>
        </div>
      )}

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
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-[240px] flex-1 items-center gap-2.5">
            <span className="shrink-0 text-xs font-bold text-slate-800">面试官拍板</span>
            <input
              type="text"
              value={humanNotes}
              onChange={(e) => setHumanNotes(e.target.value)}
              placeholder="补充你的最终评语（同步写入一键复制的正式面评）..."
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
