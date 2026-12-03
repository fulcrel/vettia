"use client";

import { useState } from "react";
import {
  Bot,
  Check,
  Eye,
  EyeOff,
  FileText,
  MessageSquarePlus,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import { MarkdownView } from "@/components/MarkdownView";
import type { ChecklistItem } from "@/lib/types";

export interface AdminProblem {
  id: string;
  slug: string;
  title: string;
  summary: string;
  description_md: string;
  hidden_rubric?: string;
  checklist: ChecklistItem[];
  duration_minutes: number;
  is_active: boolean;
  session_count?: number;
  updated_at: string;
}

interface ChatDraftPayload {
  title?: string;
  slug?: string;
  summary?: string;
  duration_minutes?: number;
  description_md?: string;
  hidden_rubric?: string;
  checklist?: ChecklistItem[];
}

interface ChatMessageItem {
  role: "user" | "assistant";
  content: string;
  draft?: ChatDraftPayload | null;
  modelUsed?: string;
}

const EMPTY_DRAFT = {
  id: "",
  slug: "",
  title: "",
  summary: "",
  duration_minutes: 60,
  is_active: true,
  description_md:
    "## 背景\n\n请使用任意熟悉的编程语言与 AI 工具在本地解决以下真实工程问题，无需部署，本地跑通即可。\n\n## 基本期望\n\n1. \n2. \n\n## 刻意留白说明\n\n未穷举的边界与异常场景请自行按工程常识收敛，并在 README 中说明假设。",
  hidden_rubric:
    "【仅面试官与 AI 评审可见，绝不下发给候选人】\n1. 候选人是否主动识别了以下隐蔽边界：\n   - \n2. 工程验证与 AI 协作质量：\n   - 是否盲目引入重型无关框架？是否补充了边界验证？",
  checklist: [
    { id: "c1", label: "演示主流程在本地真实跑通", required: true },
    { id: "c2", label: "演示至少 2 个你自己识别出的关键边界或异常场景", required: true },
    { id: "c3", label: "口述或在备注中简述核心取舍与修正过 AI 的问题", required: false },
  ] as ChecklistItem[],
};

const QUICK_CHAT_PROMPTS = [
  "帮我从零设计一道 60 分钟端到端通用技术一面题：面向通才，按 80/20 四维 MECE（逻辑30%/抽象25%/系统判断25%/AI协同20%）设计，题面精简防照抄，把隐蔽边界写入 hidden_rubric",
  "把当前题面精简掉剧透的边界细节，按 D1~D4 四维 MECE 重新组织 hidden_rubric",
  "把当前题目改造成跨数据/逻辑/交互的端到端小闭环题，避免公司通用脚手架 Skill 直接套模板",
];

export function ProblemsManager({
  problems,
  aiConfigured,
  onOpenLlmSettings,
  onChanged,
}: {
  problems: AdminProblem[];
  aiConfigured: boolean;
  onOpenLlmSettings: () => void;
  onChanged: () => Promise<void>;
}) {
  const [selectedId, setSelectedId] = useState<string>(problems[0]?.id || "NEW");
  const [draft, setDraft] = useState(() =>
    problems[0]
      ? {
          id: problems[0].id,
          slug: problems[0].slug,
          title: problems[0].title,
          summary: problems[0].summary,
          duration_minutes: problems[0].duration_minutes,
          is_active: problems[0].is_active,
          description_md: problems[0].description_md,
          hidden_rubric: problems[0].hidden_rubric || "",
          checklist: problems[0].checklist,
        }
      : { ...EMPTY_DRAFT }
  );
  const [previewMode, setPreviewMode] = useState(false);
  const [showChat, setShowChat] = useState(true);
  const [chatMessages, setChatMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectProblem = (p: AdminProblem) => {
    setSelectedId(p.id);
    setDraft({
      id: p.id,
      slug: p.slug,
      title: p.title,
      summary: p.summary,
      duration_minutes: p.duration_minutes,
      is_active: p.is_active,
      description_md: p.description_md,
      hidden_rubric: p.hidden_rubric || "",
      checklist: p.checklist,
    });
    setFeedback(null);
    setError(null);
  };

  const startNew = () => {
    setSelectedId("NEW");
    setDraft({
      ...EMPTY_DRAFT,
      slug: `task-${Date.now().toString(36).slice(-5)}`,
    });
    setPreviewMode(false);
    setFeedback(null);
    setError(null);
  };

  const applyChatDraft = (incoming: ChatDraftPayload) => {
    setDraft((prev) => ({
      ...prev,
      title: incoming.title || prev.title,
      slug:
        selectedId === "NEW" && incoming.slug
          ? incoming.slug.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 60)
          : prev.slug,
      summary: incoming.summary ?? prev.summary,
      duration_minutes: incoming.duration_minutes || prev.duration_minutes,
      description_md: incoming.description_md || prev.description_md,
      hidden_rubric: incoming.hidden_rubric ?? prev.hidden_rubric,
      checklist:
        Array.isArray(incoming.checklist) && incoming.checklist.length > 0
          ? incoming.checklist
          : prev.checklist,
    }));
    setFeedback("已将 AI 对话生成的草稿填充到左侧编辑器，核对后点击“保存题目”即可生效。");
  };

  const sendChatMessage = async (textOverride?: string) => {
    const content = (textOverride ?? chatInput).trim();
    if (!content || chatSending) return;
    setChatError(null);
    const nextHistory: ChatMessageItem[] = [...chatMessages, { role: "user", content }];
    setChatMessages(nextHistory);
    setChatInput("");
    setChatSending(true);

    try {
      const res = await fetch("/api/admin/problems/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          currentDraft: {
            title: draft.title,
            slug: draft.slug,
            summary: draft.summary,
            duration_minutes: draft.duration_minutes,
            description_md: draft.description_md,
            hidden_rubric: draft.hidden_rubric,
            checklist: draft.checklist,
          },
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        reply?: string;
        draft?: ChatDraftPayload | null;
        modelUsed?: string;
      };
      if (!res.ok) {
        setChatError(data.error || "对话请求失败");
        return;
      }
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.reply || "已生成修改建议。",
          draft: data.draft || null,
          modelUsed: data.modelUsed,
        },
      ]);
    } catch {
      setChatError("网络异常，请检查模型配置或稍后重试");
    } finally {
      setChatSending(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const isNew = selectedId === "NEW";
      const url = isNew ? "/api/admin/problems" : `/api/admin/problems/${selectedId}`;
      const method = isNew ? "POST" : "PUT";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: draft.slug,
          title: draft.title,
          summary: draft.summary,
          description_md: draft.description_md,
          hidden_rubric: draft.hidden_rubric,
          duration_minutes: Number(draft.duration_minutes) || 60,
          is_active: draft.is_active,
          checklist: draft.checklist.filter((c) => c.label.trim().length > 0),
        }),
      });
      const data = (await res.json()) as { error?: string; problem?: AdminProblem };
      if (!res.ok) {
        setError(data.error || "保存题目失败");
        return;
      }
      await onChanged();
      if (data.problem) {
        selectProblem(data.problem);
      }
      setFeedback(isNew ? "新题目已创建" : "题目已保存（历史已发场次保留原快照不受影响）");
    } catch {
      setError("网络请求失败");
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveOrDelete = async () => {
    if (selectedId === "NEW") return;
    if (!confirm("确认删除或归档此题目？已被历史面试引用的题目会自动转为停用归档。")) return;
    const res = await fetch(`/api/admin/problems/${selectedId}`, { method: "DELETE" });
    if (res.ok) {
      await onChanged();
      setFeedback("已更新题目状态");
    }
  };

  return (
    <div className="space-y-4">
      {/* Top strip: Problem selector & Chat toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          {problems.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => selectProblem(p)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                selectedId === p.id
                  ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
              }`}
            >
              {p.title}
              {!p.is_active && <span className="ml-1 text-[10px] text-slate-400">(停用)</span>}
            </button>
          ))}
          <button
            type="button"
            onClick={startNew}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              selectedId === "NEW"
                ? "bg-indigo-600 text-white"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            新建题目
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowChat((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
            showChat
              ? "border-indigo-200 bg-indigo-50 text-indigo-700"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          {showChat ? "收起 Chat 出题助手" : "打开 Chat 出题助手"}
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Problem Editor */}
        <div
          className={`rounded-2xl border border-slate-200 bg-white p-6 shadow-xs ${
            showChat ? "lg:col-span-7" : "lg:col-span-12"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                {selectedId === "NEW" ? "创建新题目（语言无关）" : "编辑题目与隐藏评分标准"}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Eye className="h-3.5 w-3.5" />
                {previewMode ? "返回编辑" : "预览题面"}
              </button>
              {selectedId !== "NEW" && (
                <button
                  type="button"
                  onClick={handleArchiveOrDelete}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  停用/删除
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "保存中..." : "保存题目"}
              </button>
            </div>
          </div>

          {feedback && (
            <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
              <Check className="h-4 w-4" />
              {feedback}
            </div>
          )}
          {error && (
            <div className="mt-4 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">题目标题</label>
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Slug 标识</label>
                <input
                  type="text"
                  disabled={selectedId !== "NEW"}
                  value={draft.slug}
                  onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">默认时长（分钟）</label>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={draft.duration_minutes}
                  onChange={(e) =>
                    setDraft({ ...draft, duration_minutes: Number(e.target.value) || 60 })
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-4">
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700">一句话简介</label>
              <input
                type="text"
                value={draft.summary}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <label className="mt-5 flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={draft.is_active}
                onChange={(e) => setDraft({ ...draft, is_active: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              启用可供发题
            </label>
          </div>

          <div className="mt-4">
            <label className="block text-xs font-medium text-slate-700">
              公开题面（下发给候选人，建议保持精简、留合理模糊地带，防止整段复制给 Agent 通关）
            </label>
            {previewMode ? (
              <div className="mt-1.5 min-h-[220px] rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <MarkdownView content={draft.description_md} />
              </div>
            ) : (
              <textarea
                rows={10}
                value={draft.description_md}
                onChange={(e) => setDraft({ ...draft, description_md: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 font-mono text-xs leading-relaxed focus:border-indigo-500 focus:outline-none"
              />
            )}
          </div>

          {/* Hidden Rubric (Admin & AI only) */}
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <EyeOff className="h-3.5 w-3.5 text-amber-700" />
                隐藏评分标准与边界陷阱（Hidden Rubric）
              </label>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                仅面试官与 AI 评审可见 · 绝不下发给候选人
              </span>
            </div>
            <textarea
              rows={6}
              value={draft.hidden_rubric}
              onChange={(e) => setDraft({ ...draft, hidden_rubric: e.target.value })}
              placeholder="把不剧透给候选人的隐蔽边界、AI 常见盲区、反过度封装要求写在这里，AI 评审将按此逐项核查交付代码..."
              className="mt-2 w-full rounded-lg border border-amber-200 bg-white p-2.5 font-mono text-xs leading-relaxed text-slate-800 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {/* Checklist editor */}
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800">
                结束前演示自查原则（展示在候选人右侧，建议写高层原则避免剧透隐藏边界）
              </label>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    checklist: [
                      ...draft.checklist,
                      { id: `c_${Date.now().toString(36)}`, label: "", required: true },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                添加项
              </button>
            </div>
            <div className="mt-2 space-y-2">
              {draft.checklist.map((item, idx) => (
                <div key={item.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) => {
                      const next = [...draft.checklist];
                      next[idx] = { ...item, label: e.target.value };
                      setDraft({ ...draft, checklist: next });
                    }}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <label className="flex items-center gap-1 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={item.required}
                      onChange={(e) => {
                        const next = [...draft.checklist];
                        next[idx] = { ...item, required: e.target.checked };
                        setDraft({ ...draft, checklist: next });
                      }}
                    />
                    必演
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        checklist: draft.checklist.filter((_, i) => i !== idx),
                      })
                    }
                    className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Chat Problem Builder */}
        {showChat && (
          <div className="flex h-[760px] flex-col rounded-2xl border border-slate-200 bg-white shadow-xs lg:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-indigo-600" />
                <div>
                  <div className="text-sm font-bold text-slate-900">AI 对话出题与调优助手</div>
                  <div className="text-[11px] text-slate-500">
                    通过对话创建新题或改造当前题目，自动拆分公开题面与隐藏 Rubric
                  </div>
                </div>
              </div>
              {chatMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setChatMessages([])}
                  className="text-[11px] text-slate-400 hover:text-slate-600"
                >
                  清空对话
                </button>
              )}
            </div>

            {!aiConfigured ? (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <Sparkles className="h-8 w-8 text-indigo-400" />
                <h4 className="mt-3 text-sm font-bold text-slate-900">尚未配置 AI 模型网关</h4>
                <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-slate-500">
                  支持 OpenAI、阿里云百炼、DeepSeek、火山方舟、Claude、Gemini 或 Ollama 本地模型。配置后即可在此用对话创建和修改题目，并自动评审面试。
                </p>
                <button
                  type="button"
                  onClick={onOpenLlmSettings}
                  className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  前往配置 AI 模型网关
                </button>
              </div>
            ) : (
              <>
                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {chatMessages.length === 0 && (
                    <div className="space-y-2">
                      <p className="text-xs text-slate-500">
                        直接说出你想考的方向、岗位或难点，或点下方快捷指令开始：
                      </p>
                      {QUICK_CHAT_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void sendChatMessage(q)}
                          className="block w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left text-xs leading-relaxed text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/40"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}

                  {chatMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`rounded-2xl p-3.5 text-xs leading-relaxed ${
                        msg.role === "user"
                          ? "ml-8 bg-slate-900 text-white"
                          : "mr-4 border border-slate-200 bg-slate-50 text-slate-800"
                      }`}
                    >
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                      {msg.draft && (
                        <div className="mt-3 rounded-xl border border-indigo-200 bg-white p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-indigo-900">
                              草稿建议：{msg.draft.title || "题目更新"}
                            </span>
                            <button
                              type="button"
                              onClick={() => applyChatDraft(msg.draft!)}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                            >
                              <Wand2 className="h-3 w-3" />
                              一键应用到左侧表单
                            </button>
                          </div>
                          {msg.draft.summary && (
                            <p className="mt-1 text-[11px] text-slate-500">{msg.draft.summary}</p>
                          )}
                          {msg.draft.hidden_rubric && (
                            <div className="mt-1.5 text-[11px] text-amber-700">
                              含隐藏 Rubric（{msg.draft.hidden_rubric.length} 字）
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}

                  {chatSending && (
                    <div className="mr-8 rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                      正在构思题目与防照抄 Rubric...
                    </div>
                  )}
                </div>

                {chatError && (
                  <div className="mx-4 mb-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                    {chatError}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendChatMessage();
                  }}
                  className="border-t border-slate-100 p-3"
                >
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) {
                          e.preventDefault();
                          void sendChatMessage();
                        }
                      }}
                      placeholder="例如：帮我出一道考并发限流或脏数据处理的 60 分钟通用题，别把边界写太死..."
                      className="flex-1 resize-none rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={chatSending || !chatInput.trim()}
                      className="inline-flex h-9 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" />
                      发送
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
