import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAdmin } from "@/lib/auth";
import { CORE_EVALUATION_DIMENSIONS } from "@/lib/dimensions";
import { extractJsonFromLlmText, getStoredLlmConfig, invokeLlm, isLlmReady } from "@/lib/llm";

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(6000),
      })
    )
    .min(1)
    .max(20),
  currentDraft: z
    .object({
      title: z.string().default(""),
      slug: z.string().default(""),
      summary: z.string().default(""),
      duration_minutes: z.number().default(60),
      description_md: z.string().default(""),
      hidden_rubric: z.string().default(""),
      checklist: z
        .array(
          z.object({
            id: z.string(),
            label: z.string(),
            required: z.boolean(),
          })
        )
        .default([]),
    })
    .optional(),
});

interface ChatDraftResponse {
  reply: string;
  draft?: {
    title?: string;
    slug?: string;
    summary?: string;
    duration_minutes?: number;
    description_md?: string;
    hidden_rubric?: string;
    checklist?: Array<{ id: string; label: string; required: boolean }>;
  } | null;
}

export async function POST(req: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const llmCfg = getStoredLlmConfig();
  if (!isLlmReady(llmCfg)) {
    return NextResponse.json(
      { error: "请先在控制台“模型与系统设置”中配置并启用任意 AI 模型网关，即可使用对话出题功能。" },
      { status: 400 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = chatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "请求参数错误" }, { status: 400 });
  }

  const dimLines = CORE_EVALUATION_DIMENSIONS.map(
    (d) => `- ${d.code} ${d.label}（权重 ${d.weight}%，${d.layer === "fundamental" ? "根本能力" : "技能工具"}）：${d.shortDesc}`
  ).join("\n");

  const systemPrompt = [
    "你是 AI 时代技术面试题设计专家，正在帮助面试官通过对话创建或修改面试题目。",
    "本系统采用【40/40/20 三维正交评判标准（通才优先 / 端到端闭环）】——80% 看人的根本思维与架构设计（D1 40% + D2 40%），20% 看 AI 协同与落地验证（D3 20%）：",
    dimLines,
    "",
    "出题核心原则：",
    "1. 通才与端到端导向：面向所有技术岗位、不限编程语言与框架，设计跨越“数据/核心逻辑/容错恢复/可用交互”至少两层的端到端小闭环问题，本地跑通即可，不考线上部署。",
    "2. 防止候选人“把题面整段复制到 Coding Agent 直接拿高分”：公开题面（description_md）应简明真实、刻意留出合理模糊地带，让候选人展现 D1 问题界定与 D2 架构权衡能力，不要替他穷举边界条件。",
    "3. 把高区分度的隐蔽边界、抽象与系统权衡点按 D1/D2/D3 写入 hidden_rubric（该字段仅面试官与 AI 评审可见，绝不下发给候选人）。",
    "4. checklist 仅保留高层演示验证原则（3~4 条），避免剧透具体隐藏边界。",
    "",
    "必须返回严格合法的 JSON：",
    '{"reply":"用简洁中文向面试官说明你的设计思路、如何按40/40/20三维标准考察通才根本能力、如何防止AI直接照抄通关","draft":{"title":"题目标题","slug":"kebab-case-slug","summary":"一句话简介","duration_minutes":60,"description_md":"Markdown 公开题面","hidden_rubric":"仅面试官和AI可见的D1-D3三维隐藏评分标准与边界陷阱","checklist":[{"id":"c1","label":"演示项","required":true}]}}',
    "如果当前轮对话只是探讨思路尚未需要改草稿，可以将 draft 设为 null；一旦给出或修改题目，请在 draft 中返回完整可直接应用的字段。",
  ].join("\n");

  const draftContext = parsed.data.currentDraft
    ? `当前编辑器中的题目草稿参考：\n${JSON.stringify(parsed.data.currentDraft, null, 2)}`
    : "当前尚未选中已有题目，正在从零设计新题。";

  try {
    const res = await invokeLlm({
      config: llmCfg,
      expectJson: true,
      timeoutMs: 120_000,
      messages: [
        { role: "system", content: `${systemPrompt}\n\n${draftContext}` },
        ...parsed.data.messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });

    const output = extractJsonFromLlmText(res.content) as ChatDraftResponse;
    return NextResponse.json({
      reply: output.reply || "已为你生成题目建议，请查看并决定是否应用到表单。",
      draft: output.draft || null,
      modelUsed: res.modelUsed,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "调用模型生成题目失败" },
      { status: 502 }
    );
  }
}
