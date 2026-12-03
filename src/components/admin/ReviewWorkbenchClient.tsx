"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  FileCode2,
  Film,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  DECISION_META,
  formatBytes,
  formatDateTime,
  formatOffsetMs,
  RECOMMENDATION_META,
  SESSION_STATUS_META,
} from "@/lib/client/format";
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
      highlights?: string[];
      concerns?: string[];
      referenced_files?: string[];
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

export function ReviewWorkbenchClient({ sessionId }: { sessionId: string }) {
  const [detail, setDetail] = useState<SessionDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rightTab, setRightTab] = useState<"report" | "code" | "media">("report");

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
  const [toast, setToast] = useState<string | null>(null);

  const loadDetail = useCallback(async () => {
    setLoading(true);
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
      setDecision(data.session.human_decision);
      setHumanNotes(data.session.human_notes || "");
    } catch {
      setError("网络请求失败");
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const playableSegments = (detail?.segments || []).filter(
    (s) => s.status === "READY" && s.merged_key
  );
  const currentSegment = playableSegments[activeSegmentIdx] || null;

  const seekToGlobalOffset = (offsetMs: number) => {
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
      applySeek();
    }
  };

  const openCodeFile = async (submissionId: string, filePath: string) => {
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
        setToast("复核结论已保存");
        await loadDetail();
      }
    } finally {
      setSavingReview(false);
    }
  };

  const handleReEvaluate = async () => {
    const res = await fetch(`/api/admin/sessions/${sessionId}/re-evaluate`, { method: "POST" });
    if (res.ok) {
      setToast("已触发重新处理与评估，请几秒后刷新查看");
      setTimeout(() => void loadDetail(), 2500);
    }
  };

  const handlePurgeMedia = async () => {
    if (!confirm("确认永久销毁本场次的所有录屏文件与代码包？该操作不可恢复。")) return;
    const res = await fetch(`/api/admin/sessions/${sessionId}/media`, { method: "DELETE" });
    if (res.ok) {
      setToast("本场次录屏与代码包已彻底销毁");
      await loadDetail();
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
  const latestSubmission = detail.submissions[0] || null;
  const stMeta = SESSION_STATUS_META[s.status] || {
    label: s.status,
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  };
  const decMeta = DECISION_META[s.human_decision] || DECISION_META.PENDING;
  const recMeta = detail.report ? RECOMMENDATION_META[detail.report.recommendation] : null;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 pb-24">
      {/* Header */}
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
                {s.candidate_role && (
                  <span className="text-xs text-slate-500">{s.candidate_role}</span>
                )}
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${stMeta.badgeClass}`}>
                  {stMeta.label}
                </span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${decMeta.badgeClass}`}>
                  {decMeta.label}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                题目：{s.problem.title} · 开始于 {formatDateTime(s.started_at)} · 交卷于{" "}
                {formatDateTime(s.submitted_at)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {toast && (
              <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700">
                {toast}
              </span>
            )}
            <button
              type="button"
              onClick={handleReEvaluate}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重跑处理/评估
            </button>
            <button
              type="button"
              onClick={handlePurgeMedia}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              销毁录像
            </button>
          </div>
        </div>
      </header>

      {/* Workbench Split Body */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left: Video Player & Timeline */}
        <section className="space-y-4 lg:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-xs">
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
              <div className="flex aspect-video flex-col items-center justify-center gap-2 text-slate-400">
                <Film className="h-8 w-8" />
                <p className="text-sm">
                  {detail.segments.some((seg) => seg.status === "DELETED")
                    ? "该场次录屏录像已被管理员按隐私策略销毁"
                    : s.status === "PROCESSING" || s.status === "SUBMITTED"
                      ? "录像分段正在由 ffmpeg 合并修复中，请稍候刷新..."
                      : "暂无可播放的录屏录像"}
                </p>
              </div>
            )}

            {/* Player Control Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-900 px-4 py-2.5 text-xs text-slate-300">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-400">录像分段：</span>
                {playableSegments.length > 0 ? (
                  playableSegments.map((seg, idx) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => setActiveSegmentIdx(idx)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        idx === activeSegmentIdx
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      分段 #{seg.seq} ({formatOffsetMs(seg.duration_ms)})
                    </button>
                  ))
                ) : (
                  <span className="text-slate-500">无</span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">倍速：</span>
                {[1, 1.25, 1.5, 2].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setPlaybackRate(rate);
                      if (videoRef.current) videoRef.current.playbackRate = rate;
                    }}
                    className={`rounded px-2 py-1 text-[11px] font-semibold ${
                      playbackRate === rate
                        ? "bg-white text-slate-900"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Clickable Timeline Bookmarks */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Clock className="h-4 w-4 text-indigo-600" />
                时间轴跳转书签（点击精准定位视频秒数）
              </h2>
              <span className="text-xs text-slate-400">
                共 {detail.report?.timeline?.length ?? 0} 个锚点
              </span>
            </div>

            <div className="mt-3.5 space-y-2">
              {(detail.report?.timeline || []).map((bm, idx) => (
                <button
                  key={`${bm.offset_ms}-${idx}`}
                  type="button"
                  onClick={() => seekToGlobalOffset(bm.offset_ms)}
                  className="flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40"
                >
                  <span className="shrink-0 rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-semibold text-white">
                    {formatOffsetMs(bm.offset_ms)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900">{bm.label}</span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          bm.category === "warning"
                            ? "bg-rose-100 text-rose-700"
                            : bm.category === "demo"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {bm.category}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">{bm.detail}</p>
                  </div>
                </button>
              ))}
              {(!detail.report || detail.report.timeline.length === 0) && (
                <p className="text-xs text-slate-400">交卷并完成处理后将在此生成可点击跳转的时间轴。</p>
              )}
            </div>
          </div>

          {/* Dual-Track Process Snapshots Gallery */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Camera className="h-4 w-4 text-emerald-600" />
                过程关键帧冗余画廊（每 30 秒自动捕获）
              </h2>
              <span className="text-xs text-slate-400">
                共 {detail.snapshots?.length ?? 0} 张
              </span>
            </div>
            {(detail.snapshots?.length ?? 0) > 0 ? (
              <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                      className="aspect-video w-full object-cover transition group-hover:scale-[1.02]"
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
              <p className="mt-2.5 text-xs text-slate-400">
                暂无关键帧冗余截图（新开启的面试会在录屏同时每 30 秒自动捕获并独立落盘，防止主视频轨异常丢过程证据）。
              </p>
            )}
          </div>
        </section>

        {/* Right: Report / Code Browser / Media & Audit */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
          <div className="flex border-b border-slate-200 px-4 pt-3">
            {[
              { id: "report" as const, label: "评估报告", icon: Sparkles },
              { id: "code" as const, label: `交付代码 (${latestSubmission?.file_count ?? 0})`, icon: Code2 },
              { id: "media" as const, label: "录屏与审计", icon: Shield },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRightTab(tab.id)}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 pb-2.5 text-xs font-semibold transition ${
                  rightTab === tab.id
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <tab.icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {rightTab === "report" && (
              <div className="space-y-5">
                {detail.report ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {recMeta && (
                        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${recMeta.badgeClass}`}>
                          {recMeta.label}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">{detail.report.model_info}</span>
                    </div>

                    {/* Factual Data Integrity & Confidence Banner */}
                    {detail.report.data_integrity?.confidence && (
                      <div
                        className={`rounded-xl border p-3.5 text-xs ${
                          detail.report.data_integrity.confidence === "LOW"
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : detail.report.data_integrity.confidence === "MEDIUM"
                              ? "border-amber-200 bg-amber-50 text-amber-900"
                              : "border-emerald-200 bg-emerald-50 text-emerald-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-bold">
                          <span className="inline-flex items-center gap-1.5">
                            <ShieldAlert className="h-4 w-4 shrink-0" />
                            数据完整性与评估置信度：
                            {detail.report.data_integrity.confidence === "HIGH"
                              ? "高（证据完整）"
                              : detail.report.data_integrity.confidence === "MEDIUM"
                                ? "中（存在局部缺失，已降级融合）"
                                : "低（关键数据缺失，已实质影响判断）"}
                          </span>
                          <span className="font-mono text-[11px] font-normal">
                            视频覆盖 {detail.report.data_integrity.videoCoveragePct}% · 快照{" "}
                            {detail.report.data_integrity.snapshotCount} 张
                          </span>
                        </div>
                        <p className="mt-1.5 leading-relaxed">
                          {detail.report.data_integrity.impactStatement}
                        </p>
                        {detail.report.data_integrity.missingSignals?.length > 0 && (
                          <div className="mt-2 border-t border-current/15 pt-1.5 text-[11px] opacity-90">
                            缺失项：{detail.report.data_integrity.missingSignals.join("；")}
                          </div>
                        )}
                      </div>
                    )}

                    <p className="rounded-xl bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700">
                      {detail.report.summary}
                    </p>

                    {Object.keys(detail.report.scores || {}).length > 0 && (
                      <div className="grid grid-cols-2 gap-2.5">
                        {Object.entries(detail.report.scores).map(([k, v]) => (
                          <div key={k} className="rounded-xl border border-slate-200 p-3">
                            <div className="text-[11px] text-slate-500">{k}</div>
                            <div className="mt-0.5 text-lg font-bold text-slate-900">{v}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Red Flags */}
                    {detail.report.red_flags.length > 0 && (
                      <div>
                        <h3 className="text-xs font-bold text-slate-900">风险与关注提示</h3>
                        <div className="mt-2 space-y-2">
                          {detail.report.red_flags.map((rf, i) => (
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

                    {/* Checklist */}
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">题面验收演示清单</h3>
                      <div className="mt-2 space-y-1.5">
                        {detail.report.checklist.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl border border-slate-200 p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-800">{item.label}</span>
                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                {item.status}
                              </span>
                            </div>
                            {item.note && (
                              <div className="mt-1 text-[11px] text-slate-500">{item.note}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Code Review Highlights */}
                    {(detail.report.code_review?.highlights?.length || 0) > 0 && (
                      <div>
                        <h3 className="text-xs font-bold text-slate-900">交付代码观察</h3>
                        <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
                          {detail.report.code_review.highlights?.map((h, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                              <span>{h}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500">面试尚未完成交卷或评估尚未运行。</p>
                )}
              </div>
            )}

            {rightTab === "code" && (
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

                    <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                      {latestSubmission.files.map((f) => (
                        <button
                          key={f.path}
                          type="button"
                          onClick={() => openCodeFile(latestSubmission.id, f.path)}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition ${
                            selectedFilePath === f.path
                              ? "bg-indigo-50 font-semibold text-indigo-700"
                              : "hover:bg-slate-50 text-slate-700"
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
                          <span>{selectedFilePath}</span>
                          {fileContent?.truncated && (
                            <span className="text-amber-300">大文件已截断预览</span>
                          )}
                        </div>
                        <pre className="max-h-96 overflow-auto bg-slate-950 p-3.5 font-mono text-[11px] leading-relaxed text-slate-100">
                          {loadingFile ? "加载中..." : fileContent?.content || ""}
                        </pre>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-500">候选人暂未上传代码压缩包。</p>
                )}
              </div>
            )}

            {rightTab === "media" && (
              <div className="space-y-4 text-xs">
                <div>
                  <h3 className="font-bold text-slate-900">录屏分段信息</h3>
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
                    {detail.segments.length === 0 && (
                      <p className="text-slate-400">暂无录屏分段记录。</p>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="font-bold text-slate-900">会话安全审计轨迹</h3>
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
        </section>
      </main>

      {/* Snapshot Lightbox Modal */}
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
              placeholder="填写简短复核评语（如：思路清晰、主动修正了 AI 边界错误，推荐进二面）..."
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
