import { getConfig } from "./config";
import { queryOne, runSql } from "./db";
import type { LlmConfig, LlmProviderProtocol } from "./types";

export interface ProviderPreset {
  id: string;
  label: string;
  protocol: LlmProviderProtocol;
  baseUrl: string;
  defaultModel: string;
  defaultVisionModel: string;
  requiresApiKey: boolean;
  notes: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "openai",
    label: "OpenAI",
    protocol: "openai_compatible",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-4.1-mini",
    defaultVisionModel: "gpt-4.1-mini",
    requiresApiKey: true,
    notes: "官方 OpenAI Chat Completions 接口，支持文本与图片多模态分析。",
  },
  {
    id: "bailian",
    label: "阿里云百炼 (DashScope)",
    protocol: "openai_compatible",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    defaultVisionModel: "qwen-vl-max",
    requiresApiKey: true,
    notes: "兼容 OpenAI 协议，推荐使用 qwen-plus / qwen3-coder-plus 做评审，qwen-vl-max 看关键帧。",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    protocol: "openai_compatible",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    defaultVisionModel: "",
    requiresApiKey: true,
    notes: "性价比极高；纯文本模型建议关闭多模态截图开关，专注源码、事件与出题对话。",
  },
  {
    id: "volcengine",
    label: "火山方舟 (豆包 Ark)",
    protocol: "openai_compatible",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    defaultModel: "doubao-1-5-pro-32k-250115",
    defaultVisionModel: "doubao-1-5-vision-pro-32k-250115",
    requiresApiKey: true,
    notes: "填写模型名或推理接入点 Endpoint ID（ep-xxx）。",
  },
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com",
    defaultModel: "claude-sonnet-4-5",
    defaultVisionModel: "claude-sonnet-4-5",
    requiresApiKey: true,
    notes: "原生 Anthropic Messages API，支持代码评审、Chat 出题与多模态关键帧分析。",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    protocol: "gemini",
    baseUrl: "https://generativelanguage.googleapis.com",
    defaultModel: "gemini-2.5-flash",
    defaultVisionModel: "gemini-2.5-flash",
    requiresApiKey: true,
    notes: "原生 Gemini generateContent API，长上下文与多模态截图分析能力强。",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    protocol: "openai_compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "anthropic/claude-sonnet-4",
    defaultVisionModel: "google/gemini-2.5-flash",
    requiresApiKey: true,
    notes: "一个 Key 路由全球主流闭源/开源模型。",
  },
  {
    id: "ollama",
    label: "Ollama / vLLM (本地私有模型)",
    protocol: "openai_compatible",
    baseUrl: "http://127.0.0.1:11434/v1",
    defaultModel: "qwen2.5-coder:14b",
    defaultVisionModel: "",
    requiresApiKey: false,
    notes: "完全本地运行，数据不出内网，无需 API Key。",
  },
  {
    id: "custom",
    label: "自定义兼容网关",
    protocol: "openai_compatible",
    baseUrl: "",
    defaultModel: "",
    defaultVisionModel: "",
    requiresApiKey: true,
    notes: "适配任意自建 OneAPI / LiteLLM / NewAPI / 企业内部模型网关。",
  },
];

const LLM_SETTINGS_KEY = "llm_config";

export function getStoredLlmConfig(): LlmConfig {
  const row = queryOne<{ value_json: string }>(
    "SELECT value_json FROM system_settings WHERE key = ?",
    LLM_SETTINGS_KEY
  );
  if (row?.value_json) {
    try {
      const parsed = JSON.parse(row.value_json) as Partial<LlmConfig>;
      return {
        enabled: parsed.enabled ?? Boolean(parsed.apiKey || parsed.presetId === "ollama"),
        protocol: parsed.protocol || "openai_compatible",
        presetId: parsed.presetId || "openai",
        baseUrl: (parsed.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, ""),
        apiKey: parsed.apiKey || "",
        model: parsed.model || "gpt-4.1-mini",
        visionModel: parsed.visionModel || "",
        enableVisionAnalysis: parsed.enableVisionAnalysis ?? false,
        temperature: typeof parsed.temperature === "number" ? parsed.temperature : 0.2,
      };
    } catch {
      // fall through to env fallback
    }
  }

  const envCfg = getConfig();
  return {
    enabled: Boolean(envCfg.openaiApiKey),
    protocol: "openai_compatible",
    presetId: envCfg.openaiApiBaseUrl ? "custom" : "openai",
    baseUrl: envCfg.openaiApiBaseUrl || "https://api.openai.com/v1",
    apiKey: envCfg.openaiApiKey || "",
    model: envCfg.evalModel || "gpt-4.1-mini",
    visionModel: "",
    enableVisionAnalysis: false,
    temperature: 0.2,
  };
}

export function saveStoredLlmConfig(input: Partial<LlmConfig> & { keepExistingApiKey?: boolean }): LlmConfig {
  const prev = getStoredLlmConfig();
  const nextApiKey =
    input.keepExistingApiKey && !input.apiKey ? prev.apiKey : (input.apiKey ?? prev.apiKey).trim();

  const next: LlmConfig = {
    enabled: input.enabled ?? prev.enabled,
    protocol: input.protocol || prev.protocol || "openai_compatible",
    presetId: input.presetId || prev.presetId || "custom",
    baseUrl: (input.baseUrl ?? prev.baseUrl).trim().replace(/\/+$/, ""),
    apiKey: nextApiKey,
    model: (input.model ?? prev.model).trim(),
    visionModel: (input.visionModel ?? prev.visionModel).trim(),
    enableVisionAnalysis: input.enableVisionAnalysis ?? prev.enableVisionAnalysis,
    temperature:
      typeof input.temperature === "number" && Number.isFinite(input.temperature)
        ? Math.min(1, Math.max(0, input.temperature))
        : prev.temperature,
  };

  const nowIso = new Date().toISOString();
  runSql(
    `INSERT INTO system_settings (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
    LLM_SETTINGS_KEY,
    JSON.stringify(next),
    nowIso
  );
  return next;
}

export function maskApiKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return "****";
  return `${key.slice(0, 4)}****${key.slice(-4)}`;
}

export function isLlmReady(cfg: LlmConfig): boolean {
  if (!cfg.enabled || !cfg.baseUrl || !cfg.model) return false;
  const preset = PROVIDER_PRESETS.find((p) => p.id === cfg.presetId);
  if (preset && !preset.requiresApiKey) return true;
  return cfg.apiKey.length > 0;
}

export interface LlmImagePart {
  mimeType: string;
  base64: string;
  caption?: string;
}

export interface LlmMessage {
  role: "system" | "user" | "assistant";
  content: string;
  images?: LlmImagePart[];
}

export interface LlmCompletionResult {
  content: string;
  modelUsed: string;
  providerLabel: string;
  latencyMs: number;
}

export function extractJsonFromLlmText(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip markdown fences if model wrapped JSON
    const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
    if (fenceMatch?.[1]) {
      return JSON.parse(fenceMatch[1].trim());
    }
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Model output does not contain valid JSON");
  }
}

export async function invokeLlm(params: {
  config?: LlmConfig;
  messages: LlmMessage[];
  expectJson?: boolean;
  useVisionModel?: boolean;
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<LlmCompletionResult> {
  const cfg = params.config || getStoredLlmConfig();
  if (!isLlmReady(cfg)) {
    throw new Error("AI 模型网关未启用或配置不完整，请在控制台“模型与系统设置”中配置。");
  }

  const hasImages = params.messages.some((m) => (m.images?.length ?? 0) > 0);
  const model =
    params.useVisionModel && hasImages && cfg.visionModel ? cfg.visionModel : cfg.model;
  const timeoutMs = params.timeoutMs ?? 60_000;
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (cfg.protocol === "anthropic") {
      const systemTexts = params.messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      const anthropicMessages = params.messages
        .filter((m) => m.role !== "system")
        .map((m) => {
          if (!m.images || m.images.length === 0) {
            return { role: m.role, content: m.content };
          }
          const blocks: Array<Record<string, unknown>> = [{ type: "text", text: m.content }];
          for (const img of m.images) {
            if (img.caption) blocks.push({ type: "text", text: img.caption });
            blocks.push({
              type: "image",
              source: {
                type: "base64",
                media_type: img.mimeType,
                data: img.base64,
              },
            });
          }
          return { role: m.role, content: blocks };
        });

      const endpoint = cfg.baseUrl.endsWith("/v1/messages")
        ? cfg.baseUrl
        : `${cfg.baseUrl}/v1/messages`;
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": cfg.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model,
          max_tokens: params.maxTokens ?? 4096,
          temperature: cfg.temperature,
          ...(systemTexts ? { system: systemTexts } : {}),
          messages: anthropicMessages,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        throw new Error(`Anthropic API HTTP ${resp.status}: ${errText.slice(0, 240)}`);
      }
      const data = (await resp.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };
      const text = (data.content || [])
        .filter((c) => c.type === "text" && c.text)
        .map((c) => c.text)
        .join("\n");
      if (!text) throw new Error("Empty response from Anthropic API");

      return {
        content: text,
        modelUsed: model,
        providerLabel: `anthropic (${cfg.presetId})`,
        latencyMs: Date.now() - startedAt,
      };
    }

    if (cfg.protocol === "gemini") {
      const systemTexts = params.messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      const contents = params.messages
        .filter((m) => m.role !== "system")
        .map((m) => {
          const parts: Array<Record<string, unknown>> = [{ text: m.content }];
          for (const img of m.images || []) {
            if (img.caption) parts.push({ text: img.caption });
            parts.push({
              inlineData: {
                mimeType: img.mimeType,
                data: img.base64,
              },
            });
          }
          return {
            role: m.role === "assistant" ? "model" : "user",
            parts,
          };
        });

      const base = cfg.baseUrl.replace(/\/v1beta\/?$/, "");
      const endpoint = `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": cfg.apiKey,
        },
        body: JSON.stringify({
          ...(systemTexts ? { systemInstruction: { parts: [{ text: systemTexts }] } } : {}),
          contents,
          generationConfig: {
            temperature: cfg.temperature,
            maxOutputTokens: params.maxTokens ?? 4096,
            ...(params.expectJson ? { responseMimeType: "application/json" } : {}),
          },
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        throw new Error(`Gemini API HTTP ${resp.status}: ${errText.slice(0, 240)}`);
      }
      const data = (await resp.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("\n")
          .trim() || "";
      if (!text) throw new Error("Empty response from Gemini API");

      return {
        content: text,
        modelUsed: model,
        providerLabel: `gemini (${cfg.presetId})`,
        latencyMs: Date.now() - startedAt,
      };
    }

    // Default: OpenAI-compatible Chat Completions
    const openAiMessages = params.messages.map((m) => {
      if (!m.images || m.images.length === 0) {
        return { role: m.role, content: m.content };
      }
      const parts: Array<Record<string, unknown>> = [{ type: "text", text: m.content }];
      for (const img of m.images) {
        if (img.caption) parts.push({ type: "text", text: img.caption });
        parts.push({
          type: "image_url",
          image_url: { url: `data:${img.mimeType};base64,${img.base64}` },
        });
      }
      return { role: m.role, content: parts };
    });

    const endpoint = cfg.baseUrl.endsWith("/chat/completions")
      ? cfg.baseUrl
      : `${cfg.baseUrl}/chat/completions`;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (cfg.apiKey) {
      headers.Authorization = `Bearer ${cfg.apiKey}`;
    }

    const reqBody: Record<string, unknown> = {
      model,
      temperature: cfg.temperature,
      messages: openAiMessages,
      max_tokens: params.maxTokens ?? 3000,
    };
    if (params.expectJson && cfg.presetId !== "ollama" && cfg.presetId !== "custom") {
      reqBody.response_format = { type: "json_object" };
    }

    // For Qwen3 family models on vLLM/custom or Bailian, disable runaway thinking chains on structured JSON tasks
    // with automatic fallback retry if the gateway rejects extra vendor fields with HTTP 400.
    let vendorExtraApplied = false;
    if (/qwen3/i.test(model)) {
      if (cfg.presetId === "bailian") {
        reqBody.enable_thinking = false;
        vendorExtraApplied = true;
      } else if (cfg.presetId === "custom" || cfg.presetId === "ollama") {
        reqBody.chat_template_kwargs = { enable_thinking: false };
        vendorExtraApplied = true;
      }
    }

    let resp = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(reqBody),
      signal: controller.signal,
    });

    if (resp.status === 400 && vendorExtraApplied) {
      delete reqBody.enable_thinking;
      delete reqBody.chat_template_kwargs;
      resp = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(reqBody),
        signal: controller.signal,
      });
    }

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      throw new Error(`OpenAI-compatible API HTTP ${resp.status}: ${errText.slice(0, 240)}`);
    }

    const data = (await resp.json()) as {
      choices?: Array<{
        finish_reason?: string;
        message?: {
          content?: string | Array<{ text?: string }> | null;
          reasoning_content?: string | null;
        };
      }>;
    };
    const choice = data.choices?.[0];
    const msgContent = choice?.message?.content;
    const text = Array.isArray(msgContent)
      ? msgContent.map((p) => p.text || "").join("\n")
      : msgContent || "";
    const reasoning = choice?.message?.reasoning_content || "";

    if (!text.trim()) {
      if (reasoning.trim() && !params.expectJson) {
        return {
          content: reasoning.trim(),
          modelUsed: model,
          providerLabel: `${cfg.presetId} (${cfg.baseUrl})`,
          latencyMs: Date.now() - startedAt,
        };
      }
      throw new Error(
        choice?.finish_reason === "length"
          ? "模型思考过程耗尽了 max_tokens 尚未输出正文，请增大 max_tokens 或更换非截断模型"
          : "Empty response from OpenAI-compatible API"
      );
    }

    return {
      content: text,
      modelUsed: model,
      providerLabel: `${cfg.presetId} (${cfg.baseUrl})`,
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testLlmConnection(cfg: LlmConfig): Promise<{
  ok: boolean;
  latencyMs: number;
  modelUsed: string;
  replyPreview: string;
  error?: string;
}> {
  const started = Date.now();
  try {
    const res = await invokeLlm({
      config: { ...cfg, enabled: true },
      messages: [
        { role: "system", content: "Reply directly with OK without lengthy explanation." },
        { role: "user", content: "Connection check. Reply OK." },
      ],
      timeoutMs: 30_000,
      maxTokens: 512,
    });
    return {
      ok: true,
      latencyMs: res.latencyMs,
      modelUsed: res.modelUsed,
      replyPreview: res.content.trim().slice(0, 100),
    };
  } catch (err: unknown) {
    let detail = err instanceof Error ? err.message : "Connection test failed";
    if (err instanceof Error && err.cause) {
      const c = err.cause as { code?: string; message?: string };
      const causeText = [c.code, c.message].filter(Boolean).join(": ");
      if (causeText && !detail.includes(causeText)) {
        detail = `${detail} (${causeText})`;
      }
    }
    return {
      ok: false,
      latencyMs: Date.now() - started,
      modelUsed: cfg.model,
      replyPreview: "",
      error: detail,
    };
  }
}
