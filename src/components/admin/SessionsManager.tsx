"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Video,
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
import { LEVEL_THRESHOLDS, type TargetLevel } from "@/lib/dimensions";
import type { AdminProblem } from "./ProblemsManager";

export interface AdminSessionListItem {
  id: string;
  problem_id: string;
  problem_title: string;
  candidate_name: string;
  candidate_role: string;
  candidate_email: string;
  target_level?: TargetLevel;
  invite_expires_at: string;
  status: string;
  duration_minutes: number;
  started_at: string | null;
  submitted_at: string | null;
  has_microphone: boolean;
  human_decision: string;
  recommendation: string | null;
  red_flag_count: number;
  segment_count: number;
  recording_bytes: number;
  recording_duration_ms: number;
  submission_count: number;
  created_at: string;
}

interface IssuedInviteModalData {
  candidateName: string;
  inviteUrl: string;
  inviteExpiresAt: string;
  inviteMessage: string;
  isRotated?: boolean;
}

export function SessionsManager({
  sessions,
  problems,
  statusFilter,
  decisionFilter,
  searchQuery,
  onFilterChange,
  onCreated,
}: {
  sessions: AdminSessionListItem[];
  problems: AdminProblem[];
  statusFilter: string;
  decisionFilter: string;
  searchQuery: string;
  onFilterChange: (next: { status?: string; decision?: string; q?: string }) => void;
  onCreated: () => Promise<void>;
}) {
  const activeProblems = problems.filter((p) => p.is_active);
  const [showCreate, setShowCreate] = useState(false);
  const [problemId, setProblemId] = useState(activeProblems[0]?.id || problems[0]?.id || "");
  const [candidateName, setCandidateName] = useState("");
  const [candidateRole, setCandidateRole] = useState("");
  const [candidateEmail, setCandidateEmail] = useState("");
  const [targetLevel, setTargetLevel] = useState<TargetLevel>("senior");
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [issuedModal, setIssuedModal] = useState<IssuedInviteModalData | null>(null);
  const [copiedField, setCopiedField] = useState<"url" | "msg" | null>(null);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const handleLoadDemo = async () => {
    setSeedingDemo(true);
    try {
      const res = await fetch("/api/admin/demo/seed", { method: "POST" });
      if (res.ok) {
        await onCreated();
      }
    } finally {
      setSeedingDemo(false);
    }
  };

  const openCreateModal = () => {
    const first = activeProblems[0] || problems[0];
    if (first) {
      setProblemId(first.id);
      setDurationMinutes(first.duration_minutes || 60);
    }
    setCandidateName("");
    setCandidateRole("");
    setCandidateEmail("");
    setTargetLevel("senior");
    setExpiresInHours(72);
    setCreateError(null);
    setShowCreate(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch("/api/admin/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problemId,
          candidateName,
          candidateRole,
          candidateEmail,
          targetLevel,
          expiresInHours: Number(expiresInHours),
          durationMinutes: Number(durationMinutes),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        inviteUrl?: string;
        inviteExpiresAt?: string;
        inviteMessage?: string;
      };
      if (!res.ok || !data.inviteUrl) {
        setCreateError(data.error || "创建失败");
        return;
      }
      setShowCreate(false);
      setIssuedModal({
        candidateName,
        inviteUrl: data.inviteUrl,
        inviteExpiresAt: data.inviteExpiresAt || "",
        inviteMessage: data.inviteMessage || data.inviteUrl,
      });
      await onCreated();
    } catch {
      setCreateError("网络异常，请重试");
    } finally {
      setCreating(false);
    }
  };

  const handleRotateLink = async (s: AdminSessionListItem) => {
    if (!confirm(`确认为 ${s.candidate_name} 重新签发一次性链接？旧链接与旧会话凭证将立即失效。`)) {
      return;
    }
    const res = await fetch(`/api/admin/sessions/${s.id}/rotate-link`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expiresInHours: 48 }),
    });
    const data = (await res.json()) as {
      error?: string;
      inviteUrl?: string;
      inviteExpiresAt?: string;
      inviteMessage?: string;
    };
    if (!res.ok || !data.inviteUrl) {
      alert(data.error || "重签发失败");
      return;
    }
    setIssuedModal({
      candidateName: s.candidate_name,
      inviteUrl: data.inviteUrl,
      inviteExpiresAt: data.inviteExpiresAt || "",
      inviteMessage: data.inviteMessage || data.inviteUrl,
      isRotated: true,
    });
    await onCreated();
  };

  const copyText = async (text: string, field: "url" | "msg") => {
    await navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="搜索候选人姓名 / 岗位 / 邮箱"
              value={searchQuery}
              onChange={(e) => onFilterChange({ q: e.target.value })}
              className="w-64 rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => onFilterChange({ status: e.target.value })}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="ALL">全部流程状态</option>
            <option value="CREATED">待开始</option>
            <option value="CODING">面试中</option>
            <option value="PROCESSING">处理中</option>
            <option value="COMPLETED">待复核</option>
            <option value="EXPIRED">已过期</option>
            <option value="ABORTED">已作废</option>
          </select>

          <select
            value={decisionFilter}
            onChange={(e) => onFilterChange({ decision: e.target.value })}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700"
          >
            <option value="ALL">全部复核结论</option>
            <option value="PENDING">未拍板</option>
            <option value="PASS">通过 · 进二面</option>
            <option value="HOLD">待定</option>
            <option value="REJECT">不通过</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={seedingDemo}
            onClick={handleLoadDemo}
            title="零 API Key 载入 2 场内置演示面评样例（高分通过 + 红线淘汰）"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
            {seedingDemo ? "正在载入样例..." : "载入演示样例"}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            创建面试并生成一次性链接
          </button>
        </div>
      </div>

      {/* Sessions Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">候选人</th>
                <th className="px-4 py-3 font-medium">题目</th>
                <th className="px-4 py-3 font-medium">流程状态</th>
                <th className="px-4 py-3 font-medium">录屏与代码</th>
                <th className="px-4 py-3 font-medium">评估与结论</th>
                <th className="px-4 py-3 font-medium">创建 / 有效期</th>
                <th className="px-4 py-3 text-right font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sessions.map((s) => {
                const stMeta = SESSION_STATUS_META[s.status] || {
                  label: s.status,
                  badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                };
                const decMeta = DECISION_META[s.human_decision] || DECISION_META.PENDING;
                const recMeta = s.recommendation ? RECOMMENDATION_META[s.recommendation] : null;
                const canRotate = !["SUBMITTED", "PROCESSING", "COMPLETED", "PARTIAL_READY"].includes(
                  s.status
                );

                return (
                  <tr key={s.id} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <span>{s.candidate_name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {LEVEL_THRESHOLDS[s.target_level || "senior"]?.label || "高级工程师"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {[s.candidate_role, s.candidate_email].filter(Boolean).join(" · ") || "—"}
                      </div>
                    </td>
                    <td className="max-w-[200px] px-4 py-3.5">
                      <div className="truncate font-medium text-slate-800">{s.problem_title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        限时 {s.duration_minutes} 分钟
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${stMeta.badgeClass}`}
                      >
                        {stMeta.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <Video className="h-3.5 w-3.5 text-slate-400" />
                        <span>
                          {s.segment_count > 0
                            ? `${formatOffsetMs(s.recording_duration_ms)} · ${formatBytes(s.recording_bytes)}`
                            : "暂无录像"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-400">
                        代码提交 {s.submission_count} 次
                        {s.red_flag_count > 0 && (
                          <span className="ml-2 inline-flex items-center gap-0.5 text-amber-700">
                            <AlertTriangle className="h-3 w-3" />
                            {s.red_flag_count} 提示
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${decMeta.badgeClass}`}
                        >
                          {decMeta.label}
                        </span>
                        {recMeta && (
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${recMeta.badgeClass}`}>
                            {recMeta.label}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[11px] text-slate-500">
                      <div>建于 {formatDateTime(s.created_at)}</div>
                      <div className="mt-0.5 text-slate-400">
                        有效至 {formatDateTime(s.invite_expires_at)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {canRotate && (
                          <button
                            type="button"
                            onClick={() => handleRotateLink(s)}
                            title="作废旧链接并重新签发一次性链接"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            重发链接
                          </button>
                        )}
                        <Link
                          href={`/admin/sessions/${s.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          查看面评
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {sessions.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-500">
                    <div>还没有面试记录。点击右上角“创建面试并生成一次性链接”发出第一场面试，</div>
                    <div className="mt-2">
                      或先{" "}
                      <button
                        type="button"
                        onClick={handleLoadDemo}
                        disabled={seedingDemo}
                        className="font-semibold text-indigo-600 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-800"
                      >
                        一键载入演示样例
                      </button>{" "}
                      零 API Key 预览 40/40/20 面试评价报告与代码工作台。
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Session Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">新建面试 · 生成一次性安全链接</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">选择题目</label>
                <select
                  required
                  value={problemId}
                  onChange={(e) => {
                    setProblemId(e.target.value);
                    const found = problems.find((p) => p.id === e.target.value);
                    if (found) setDurationMinutes(found.duration_minutes || 60);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {activeProblems.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}（{p.duration_minutes} 分钟）
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">候选人姓名 *</label>
                  <input
                    type="text"
                    required
                    placeholder="例如：张三"
                    value={candidateName}
                    onChange={(e) => setCandidateName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">应聘岗位（选填）</label>
                  <input
                    type="text"
                    placeholder="例如：后端 / 全栈 / 算法工程"
                    value={candidateRole}
                    onChange={(e) => setCandidateRole(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">目标职级门槛（40/40/20 三维标准）</label>
                  <select
                    value={targetLevel}
                    onChange={(e) => setTargetLevel(e.target.value as TargetLevel)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="mid">初中级工程师（P5-P6 · 总分≥68 / D1≥70 / D2≥60）</option>
                    <option value="senior">高级工程师（P7 · 总分≥75 / D1·D2均≥70）</option>
                    <option value="staff">资深 / 架构师（P8+ · 总分≥82 / D1·D2均≥80）</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">候选人邮箱（选填）</label>
                  <input
                    type="email"
                    placeholder="candidate@example.com"
                    value={candidateEmail}
                    onChange={(e) => setCandidateEmail(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">链接有效期</label>
                  <select
                    value={expiresInHours}
                    onChange={(e) => setExpiresInHours(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value={24}>24 小时内有效</option>
                    <option value={72}>3 天内有效（推荐）</option>
                    <option value={168}>7 天内有效</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">面试最长时长（分钟）</label>
                  <input
                    type="number"
                    min={10}
                    max={180}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value) || 60)}
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {createError && (
                <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {createError}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  {creating ? "生成中..." : "生成一次性链接"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issued One-Time Link Modal */}
      {issuedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-700">
                <Check className="h-5 w-5" />
                <h2 className="text-base font-bold text-slate-900">
                  {issuedModal.isRotated ? "已重新签发恢复链接" : "一次性面试链接已生成"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIssuedModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              安全机制说明：服务端仅保存此链接的 SHA-256 哈希，明文仅此次展示。关闭窗口后若需重发，请点击列表中的“重发链接”轮换新令牌。
            </div>

            <div className="mt-4">
              <label className="block text-xs font-medium text-slate-600">
                专属一次性链接（有效至 {formatDateTime(issuedModal.inviteExpiresAt)}）
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={issuedModal.inviteUrl}
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800"
                />
                <button
                  type="button"
                  onClick={() => copyText(issuedModal.inviteUrl, "url")}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {copiedField === "url" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedField === "url" ? "已复制" : "复制链接"}
                </button>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600">
                  一键发送给候选人的邀请文案（可直接粘贴到飞书/微信/邮件）
                </label>
                <button
                  type="button"
                  onClick={() => copyText(issuedModal.inviteMessage, "msg")}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  {copiedField === "msg" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedField === "msg" ? "邀请文案已复制" : "一键复制邀请文案"}
                </button>
              </div>
              <textarea
                readOnly
                rows={8}
                value={issuedModal.inviteMessage}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-700"
              />
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setIssuedModal(null)}
                className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
