import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdmin, getClientIp, recordAuditLog } from "@/lib/auth";
import {
  getStoredLlmConfig,
  isLlmReady,
  maskApiKey,
  PROVIDER_PRESETS,
  saveStoredLlmConfig,
  testLlmConnection,
} from "@/lib/llm";

const saveSchema = z.object({
  enabled: z.boolean(),
  protocol: z.enum(["openai_compatible", "anthropic", "gemini"]),
  presetId: z.string().min(1).max(40),
  baseUrl: z.string().trim().max(300),
  apiKey: z.string().max(400).optional(),
  clearApiKey: z.boolean().optional(),
  model: z.string().trim().max(120),
  visionModel: z.string().trim().max(120).default(""),
  enableVisionAnalysis: z.boolean().default(false),
  temperature: z.number().min(0).max(1).default(0.2),
});

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const cfg = getStoredLlmConfig();
  return NextResponse.json({
    config: {
      enabled: cfg.enabled,
      protocol: cfg.protocol,
      presetId: cfg.presetId,
      baseUrl: cfg.baseUrl,
      hasApiKey: cfg.apiKey.length > 0,
      apiKeyMasked: maskApiKey(cfg.apiKey),
      model: cfg.model,
      visionModel: cfg.visionModel,
      enableVisionAnalysis: cfg.enableVisionAnalysis,
      temperature: cfg.temperature,
      ready: isLlmReady(cfg),
    },
    presets: PROVIDER_PRESETS,
  });
}

export async function PUT(req: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
  }

  const saved = saveStoredLlmConfig({
    enabled: parsed.data.enabled,
    protocol: parsed.data.protocol,
    presetId: parsed.data.presetId,
    baseUrl: parsed.data.baseUrl,
    apiKey: parsed.data.clearApiKey ? "" : parsed.data.apiKey,
    keepExistingApiKey: !parsed.data.clearApiKey && !parsed.data.apiKey,
    model: parsed.data.model,
    visionModel: parsed.data.visionModel,
    enableVisionAnalysis: parsed.data.enableVisionAnalysis,
    temperature: parsed.data.temperature,
  });

  recordAuditLog({
    actorType: "admin",
    actorId: admin.id,
    action: "settings.llm_updated",
    targetType: "system_settings",
    targetId: "llm_config",
    meta: {
      enabled: saved.enabled,
      protocol: saved.protocol,
      presetId: saved.presetId,
      model: saved.model,
      enableVisionAnalysis: saved.enableVisionAnalysis,
    },
    ipAddress: await getClientIp(),
  });

  return NextResponse.json({
    ok: true,
    config: {
      enabled: saved.enabled,
      protocol: saved.protocol,
      presetId: saved.presetId,
      baseUrl: saved.baseUrl,
      hasApiKey: saved.apiKey.length > 0,
      apiKeyMasked: maskApiKey(saved.apiKey),
      model: saved.model,
      visionModel: saved.visionModel,
      enableVisionAnalysis: saved.enableVisionAnalysis,
      temperature: saved.temperature,
      ready: isLlmReady(saved),
    },
  });
}

export async function POST(req: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const current = getStoredLlmConfig();
  let override: Partial<z.infer<typeof saveSchema>> = {};
  try {
    const raw = (await req.json()) as Partial<z.infer<typeof saveSchema>>;
    if (raw && typeof raw === "object") override = raw;
  } catch {
    // test saved config directly
  }

  const testCfg = {
    ...current,
    protocol: override.protocol || current.protocol,
    presetId: override.presetId || current.presetId,
    baseUrl: (override.baseUrl ?? current.baseUrl).trim().replace(/\/+$/, ""),
    apiKey: override.apiKey ? override.apiKey.trim() : current.apiKey,
    model: (override.model ?? current.model).trim(),
    enabled: true,
  };

  const result = await testLlmConnection(testCfg);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
