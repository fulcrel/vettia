export type TargetLevel = "mid" | "senior" | "staff";
export type BarsGrade = "L1" | "L2" | "L3" | "L4";

export type CoreDimensionKey =
  | "thinking_logic"
  | "architecture_design"
  | "ai_verification";

export interface EvaluationDimensionDef {
  key: CoreDimensionKey;
  code: "D1" | "D2" | "D3";
  layer: "fundamental" | "craft";
  weight: number; // integer percentage, sums to 100
  label: string;
  shortDesc: string;
  boundaryRule: string;
  bars: Record<BarsGrade, string>;
}

export const CORE_EVALUATION_DIMENSIONS: EvaluationDimensionDef[] = [
  {
    key: "thinking_logic",
    code: "D1",
    layer: "fundamental",
    weight: 40,
    label: "思维与问题定义",
    shortDesc: "脑子清不清：抓住问题本质、收敛留白假设、核心逻辑与边界推理严密",
    boundaryRule:
      "只看对模糊需求的本质界定、假设收敛以及核心逻辑与边界反例是否严密自洽；不看代码如何分层、框架选型或 AI 操作手法。",
    bars: {
      L1: "0-49：未理解问题本质或交付偏题；核心逻辑存在明显错误、边界自相矛盾，直接照搬模糊题面。",
      L2: "50-69：覆盖显式主流程逻辑，但对刻意留白处未作假设收敛，漏掉多个隐蔽逻辑边界。",
      L3: "70-84：从第一性原理清晰界定目标、非目标与关键假设；核心逻辑与隐蔽边界严密自洽，文档口径与实现一致。",
      L4: "85-100：迅速拆解出清晰无重叠的问题层次并抓住不变量，主动预判并严密处理极易遗漏的逻辑反例。",
    },
  },
  {
    key: "architecture_design",
    code: "D2",
    layer: "fundamental",
    weight: 40,
    label: "架构与系统设计",
    shortDesc: "方案好不好：抽象克制清晰、选型贴合约束、通才跨层打通容错与端到端闭环",
    boundaryRule:
      "只看抽象建模品位、技术选型权衡、持久化与异常恢复及跨层端到端闭环意识（抵抗面条脚本、过度设计与窄工种画地为牢）；不看需求口径对错或提示词技巧。",
    bars: {
      L1: "0-49：面条式巨型脚本或重型框架选型失配，或窄工种画地为牢（只写半截内存代码不管运行/交互/恢复），遇脏数据即崩。",
      L2: "50-69：有基础文件拆分、报错与存储，但核心逻辑与外围明显耦合或局限在惯性栈，对恢复、损坏容错或规模退化缺少考量。",
      L3: "70-84：模型抽象简洁解耦、选型克制零摩擦；具备良好技术广度，合理打通数据、核心逻辑、持久化恢复与可用交互并说明取舍。",
      L4: "85-100：通才架构师全局直觉，抽象精准克制、跨域端到端闭环扎实，主动划定故障/性能/安全边界并明示演进前提。",
    },
  },
  {
    key: "ai_verification",
    code: "D3",
    layer: "craft",
    weight: 20,
    label: "AI 协同与落地验证",
    shortDesc: "手脚稳不稳：清晰上下文驾驭 AI、审查清理幻觉冗余、测试演示验实交付",
    boundaryRule:
      "只看与 AI 的上下文约束、审查纠偏幻觉/冗余、测试与演示验证执行及认知所有权；权重封顶 20%，防止工具技巧或公司 Skill 掩盖前 80% 根本能力短板。",
    bars: {
      L1: "0-49：整段盲贴、报错即整段丢回循环碰运气，残留明显 AI 幻觉代码/无关文件，缺乏有效验证。",
      L2: "50-69：能借助 AI 跑通主流程，但基本顺从 AI 首次方案，较少主动约束架构、清理冗余或补边界测试。",
      L3: "70-84：先给结构化上下文与约束再分步实现，主动清理 AI 冗余并修复 AI 盲区，配合针对性测试与清晰演示闭环。",
      L4: "85-100：像 Tech Lead 指挥初级工程师一样高杠杆运用 AI，用反例暴露并根因级纠偏模型错误，交付物干净可控。",
    },
  },
];

export interface LevelThresholdConfig {
  id: TargetLevel;
  label: string;
  subtitle: string;
  minWeightedTotal: number;
  strongYesMinTotal: number;
  minD1: number;
  minD2: number;
  minD3: number;
  requireOneFundamentalAtLeast?: number;
}

export const LEVEL_THRESHOLDS: Record<TargetLevel, LevelThresholdConfig> = {
  mid: {
    id: "mid",
    label: "初中级工程师",
    subtitle: "P5-P6 / L3-L4 · 总分≥68 · D1≥70 / D2≥60",
    minWeightedTotal: 68,
    strongYesMinTotal: 80,
    minD1: 70,
    minD2: 60,
    minD3: 60,
  },
  senior: {
    id: "senior",
    label: "高级工程师",
    subtitle: "P7 / L5 · 总分≥75 · D1/D2均≥70且至少一项≥80",
    minWeightedTotal: 75,
    strongYesMinTotal: 84,
    minD1: 70,
    minD2: 70,
    minD3: 65,
    requireOneFundamentalAtLeast: 80,
  },
  staff: {
    id: "staff",
    label: "资深 / 架构师",
    subtitle: "P8+ / L6+ · 总分≥82 · D1/D2均≥80",
    minWeightedTotal: 82,
    strongYesMinTotal: 88,
    minD1: 80,
    minD2: 80,
    minD3: 65,
  },
};

export function scoreToBarsGrade(score: number): BarsGrade {
  if (score >= 85) return "L4";
  if (score >= 70) return "L3";
  if (score >= 50) return "L2";
  return "L1";
}

export interface RubricVerdictResult {
  targetLevel: TargetLevel;
  targetLevelLabel: string;
  weightedScore: number;
  fundamentalScore: number; // average of D1 (40%) and D2 (40%), i.e. 0-100
  craftScore: number; // D3 (20%) score, 0-100
  grades: Record<CoreDimensionKey, BarsGrade>;
  levelPassed: boolean;
  levelGapReasons: string[];
  triggeredRedLines: Array<{ code: "R1" | "R2" | "R3" | "R4"; title: string; detail: string }>;
  finalRecommendation: "STRONG_YES" | "YES" | "NEEDS_REVIEW" | "NO";
}

export function evaluateRubricVerdict(params: {
  targetLevel: TargetLevel;
  scores: Record<CoreDimensionKey, number>;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  deliveryOffTopicOrEmpty: boolean;
  integrityRiskFlagged: boolean;
  modelRecommendation: "STRONG_YES" | "YES" | "NEEDS_REVIEW" | "NO";
}): RubricVerdictResult {
  const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  const d1 = clamp(params.scores.thinking_logic);
  const d2 = clamp(params.scores.architecture_design);
  const d3 = clamp(params.scores.ai_verification);

  const weightedScore = Math.round(d1 * 0.4 + d2 * 0.4 + d3 * 0.2);
  const fundamentalScore = Math.round((d1 + d2) / 2);
  const craftScore = d3;

  const grades: Record<CoreDimensionKey, BarsGrade> = {
    thinking_logic: scoreToBarsGrade(d1),
    architecture_design: scoreToBarsGrade(d2),
    ai_verification: scoreToBarsGrade(d3),
  };

  const levelCfg = LEVEL_THRESHOLDS[params.targetLevel] || LEVEL_THRESHOLDS.senior;
  const levelGapReasons: string[] = [];
  if (weightedScore < levelCfg.minWeightedTotal) {
    levelGapReasons.push(`加权总分 ${weightedScore} 低于${levelCfg.label}门槛（≥${levelCfg.minWeightedTotal}）`);
  }
  if (d1 < levelCfg.minD1) {
    levelGapReasons.push(`D1 思维与问题定义 ${d1} 低于门槛（≥${levelCfg.minD1}）`);
  }
  if (d2 < levelCfg.minD2) {
    levelGapReasons.push(`D2 架构与系统设计 ${d2} 低于门槛（≥${levelCfg.minD2}）`);
  }
  if (d3 < levelCfg.minD3) {
    levelGapReasons.push(`D3 AI 协同与落地验证 ${d3} 低于门槛（≥${levelCfg.minD3}）`);
  }
  if (
    levelCfg.requireOneFundamentalAtLeast &&
    Math.max(d1, d2) < levelCfg.requireOneFundamentalAtLeast
  ) {
    levelGapReasons.push(
      `D1 / D2 根本能力中尚未有一项达到亮点线（≥${levelCfg.requireOneFundamentalAtLeast}）`
    );
  }
  const levelPassed = levelGapReasons.length === 0;

  const triggeredRedLines: RubricVerdictResult["triggeredRedLines"] = [];
  if (params.deliveryOffTopicOrEmpty) {
    triggeredRedLines.push({
      code: "R1",
      title: "R1 · 交付偏题或无效",
      detail: "提交物与面试题目严重不符、空壳或未体现核心功能实现。",
    });
  }

  if (d1 < 50 || d2 < 50 || (d1 < 55 && d2 < 55)) {
    triggeredRedLines.push({
      code: "R2",
      title: "R2 · 根本能力失守（一票否决）",
      detail: `D1=${d1}, D2=${d2}（触发任一根本维度<50 或双项<55），不可靠 D3 工具分拉高过线。`,
    });
  }

  if (params.integrityRiskFlagged) {
    triggeredRedLines.push({
      code: "R3",
      title: "R3 · 诚信或私有资产合规风险",
      detail: "检测到疑似违规、代打或前雇主专有资产线索，须人工介入复核。",
    });
  }

  if (params.confidence === "LOW") {
    triggeredRedLines.push({
      code: "R4",
      title: "R4 · 关键证据缺失门控（实事求是降级）",
      detail: "录屏与关键帧等关键证据缺失导致评估置信度为 LOW，系统禁止给出推荐通过结论。",
    });
  }

  let finalRecommendation: "STRONG_YES" | "YES" | "NEEDS_REVIEW" | "NO";
  const hasR1 = triggeredRedLines.some((r) => r.code === "R1");
  const hasR2 = triggeredRedLines.some((r) => r.code === "R2");
  const hasR3 = triggeredRedLines.some((r) => r.code === "R3");
  const hasR4 = triggeredRedLines.some((r) => r.code === "R4");

  if (hasR1) {
    finalRecommendation = "NO";
  } else if (hasR4) {
    finalRecommendation = hasR2 && params.modelRecommendation === "NO" ? "NO" : "NEEDS_REVIEW";
  } else if (hasR2) {
    finalRecommendation = "NO";
  } else if (hasR3) {
    finalRecommendation = "NEEDS_REVIEW";
  } else if (levelPassed && weightedScore >= levelCfg.strongYesMinTotal && Math.min(d1, d2) >= 75) {
    finalRecommendation = "STRONG_YES";
  } else if (levelPassed) {
    finalRecommendation = "YES";
  } else if (weightedScore >= levelCfg.minWeightedTotal - 10) {
    finalRecommendation = "NEEDS_REVIEW";
  } else {
    finalRecommendation = "NO";
  }

  return {
    targetLevel: levelCfg.id,
    targetLevelLabel: levelCfg.label,
    weightedScore,
    fundamentalScore,
    craftScore,
    grades,
    levelPassed,
    levelGapReasons,
    triggeredRedLines,
    finalRecommendation,
  };
}

// Backward-compatible Chinese labels for 3-dim (40/40/20) + legacy reports
export const DIMENSION_LABEL_MAP: Record<string, string> = {
  ...Object.fromEntries(CORE_EVALUATION_DIMENSIONS.map((d) => [d.key, `${d.code}. ${d.label}`])),
  problem_logic: "问题界定与逻辑严密性（旧版）",
  abstraction_structure: "抽象建模与结构品位（旧版）",
  systems_judgment: "系统全局观与架构判断（旧版）",
  logic: "逻辑性（旧版）",
  architecture_decision: "架构决策能力（旧版）",
  abstraction: "抽象能力（旧版）",
  systems_thinking: "系统化思维（旧版）",
  structured_thinking: "结构化思维（旧版）",
  ai_collaboration: "AI 协同能力（旧版）",
  delivery: "任务交付与问题解决（旧版）",
  engineering_quality: "工程质量与架构判断（旧版）",
  verification: "边界意识与验证习惯（旧版）",
};

export const DIMENSION_META_MAP: Record<string, EvaluationDimensionDef> = Object.fromEntries(
  CORE_EVALUATION_DIMENSIONS.map((d) => [d.key, d])
);
