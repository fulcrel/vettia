"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Cpu, Eye, PlugZap, RefreshCw, Save, ShieldCheck, XCircle } from "lucide-react";
import type { LlmProviderProtocol } from "@/lib/types";

interface ProviderPreset {
  id: string;
  label: string;
  protocol: LlmProviderProtocol;
  baseUrl: string;
  defaultModel: string;
  defaultVisionModel: string;
  requiresApiKey: boolean;
  notes: string;
}

interface StoredConfigView {
  enabled: boolean;
  protocol: LlmProviderProtocol;
  presetId: string;
  baseUrl: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  model: string;
  visionModel: string;
  enableVisionAnalysis: boolean;
  temperature: number;
  ready: boolean;
}

export function LlmSettingsPanel({ onSaved }: { onSaved?: () => Promise<void> }) {
  const [loading, setLoading] = useState(true);
  const [presets, setPresets] = useState<ProviderPreset[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [protocol, setProtocol] = useState<LlmProviderProtocol>("openai_compatible");
  const [presetId, setPresetId] = useState("bailian");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiKeyMasked, setApiKeyMasked] = useState("");
  const [hasApiKey, setHasApiKey] = useState(false);
  const [model, setModel] = useState("");
  const [visionModel, setVisionModel] = useState("");
  const [enableVisionAnalysis, setEnableVisionAnalysis] = useState(false);
  const [temperature, setTemperature] = useState(0.2);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/settings/llm", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { config: StoredConfigView; presets: ProviderPreset[] };
      setPresets(data.presets);
      setEnabled(data.config.enabled);
      setProtocol(data.config.protocol);
      setPresetId(data.config.presetId);
      setBaseUrl(data.config.baseUrl);
      setHasApiKey(data.config.hasApiKey);
      setApiKeyMasked(data.config.apiKeyMasked);
      setModel(data.config.model);
      setVisionModel(data.config.visionModel);
      setEnableVisionAnalysis(data.config.enableVisionAnalysis);
      setTemperature(data.config.temperature);
      setApiKeyInput("");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const applyPreset = (p: ProviderPreset) => {
    setPresetId(p.id);
    setProtocol(p.protocol);
    if (p.baseUrl) setBaseUrl(p.baseUrl);
    if (p.defaultModel) setModel(p.defaultModel);
    setVisionModel(p.defaultVisionModel);
    setEnableVisionAnalysis(Boolean(p.defaultVisionModel));
    setStatusMsg(null);
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/settings/llm", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled,
          protocol,
          presetId,
          baseUrl,
          apiKey: apiKeyInput.trim() || undefined,
          model,
          visionModel,
          enableVisionAnalysis,
          temperature,
        }),
      });
      const data = (await res.json()) as { error?: string; config?: StoredConfigView };
      if (!res.ok) {
        setStatusMsg({ ok: false, text: data.error || "保存失败" });
        return;
      }
      if (data.config) {
        setHasApiKey(data.config.hasApiKey);
        setApiKeyMasked(data.config.apiKeyMasked);
        setApiKeyInput("");
      }
      setStatusMsg({
        ok: true,
        text: "模型网关配置已保存到本地数据库。现在可以使用“Chat 创建/修改题目”以及自动生成面试 AI 评估报告（已有场次可点重跑评估）。",
      });
      if (onSaved) await onSaved();
    } catch {
      setStatusMsg({ ok: false, text: "网络请求失败" });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/settings/llm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          protocol,
          presetId,
          baseUrl,
          apiKey: apiKeyInput.trim() || undefined,
          model,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        modelUsed?: string;
        replyPreview?: string;
        error?: string;
      };
      if (data.ok) {
        setStatusMsg({
          ok: true,
          text: `连接成功！模型 ${data.modelUsed} 耗时 ${data.latencyMs}ms，返回：“${data.replyPreview}”`,
        });
      } else {
        setStatusMsg({ ok: false, text: `连接失败：${data.error || "请检查地址、模型名与 API Key"}` });
      }
    } catch {
      setStatusMsg({ ok: false, text: "测试请求异常" });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-16">
        <RefreshCw className="h-5 w-5 animate-spin text-indigo-600" />
      </div>
    );
  }

  const activePreset = presets.find((p) => p.id === presetId);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">多平台 AI 模型网关配置</h2>
              <p className="text-xs text-slate-500">
                支持 OpenAI、阿里云百炼、DeepSeek、火山方舟、Anthropic Claude、Google Gemini、OpenRouter、Ollama 本地模型及任意自建兼容网关
              </p>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            启用 AI 自动评估与 Chat 出题
          </label>
        </div>

        {/* Preset Selector Grid */}
        <div className="mt-5">
          <div className="text-xs font-semibold text-slate-700">快速选择平台预设（可一键填入默认协议与端点）</div>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className={`rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                  presetId === p.id
                    ? "border-indigo-600 bg-indigo-50 font-semibold text-indigo-900 ring-1 ring-indigo-600/20"
                    : "border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300 hover:bg-white"
                }`}
              >
                <div className="truncate">{p.label}</div>
                <div className="mt-0.5 text-[10px] font-normal text-slate-500">{p.protocol}</div>
              </button>
            ))}
          </div>
          {activePreset && (
            <p className="mt-2 text-xs text-slate-500">{activePreset.notes}</p>
          )}
        </div>

        {/* Form fields */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700">接口协议类型</label>
            <select
              value={protocol}
              onChange={(e) => setProtocol(e.target.value as LlmProviderProtocol)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="openai_compatible">OpenAI Compatible (/chat/completions)</option>
              <option value="anthropic">Anthropic Native (/v1/messages)</option>
              <option value="gemini">Google Gemini Native (:generateContent)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">API Base URL</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.openai.com/v1"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              主评估与出题模型（Model ID）
            </label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="如 gpt-4.1-mini / qwen-plus / deepseek-chat / claude-sonnet-4-5"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              API Key
              {hasApiKey && (
                <span className="ml-2 font-mono text-[11px] text-emerald-700">
                  已配置 ({apiKeyMasked})，留空保持原密钥不变
                </span>
              )}
            </label>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={hasApiKey ? "留空保持已保存的 API Key" : "sk-...（Ollama 本地模型可留空）"}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>
        </div>

        {/* Multimodal Vision Section */}
        <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={enableVisionAnalysis}
                onChange={(e) => setEnableVisionAnalysis(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <Eye className="h-4 w-4 text-indigo-600" />
              开启多模态过程关键帧视觉分析（抽样 6 张 30 秒冗余截图辅助评估）
            </label>
          </div>
          {enableVisionAnalysis && (
            <div className="mt-3">
              <label className="block text-xs font-medium text-slate-600">
                视觉模型名（选填：若主模型已支持看图如 GPT-4.1 / Claude / Gemini 可留空自动复用；百炼等平台可填 qwen-vl-max）
              </label>
              <input
                type="text"
                value={visionModel}
                onChange={(e) => setVisionModel(e.target.value)}
                placeholder="留空则直接使用上方主模型"
                className="mt-1 w-full max-w-md rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
              />
            </div>
          )}
        </div>

        {statusMsg && (
          <div
            className={`mt-4 flex items-start gap-2 rounded-xl border px-4 py-3 text-xs ${
              statusMsg.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {statusMsg.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            密钥仅存于本地 data/ai-interview.db（已加入 .gitignore），绝不写入代码仓库
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={testing}
              onClick={handleTest}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <PlugZap className="h-3.5 w-3.5" />
              {testing ? "测试连通性中..." : "测试连接"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "保存中..." : "保存配置"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
