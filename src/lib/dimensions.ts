export type TargetLevel = "mid" | "senior" | "staff";
export type BarsGrade = "L1" | "L2" | "L3" | "L4";

export type CoreDimensionKey =
  | "problem_logic"
  | "abstraction_structure"
  | "systems_judgment"
  | "ai_verification";

export interface EvaluationDimensionDef {
  key: CoreDimensionKey;
  code: "D1" | "D2" | "D3" | "D4";
  layer: "fundamental" | "craft";
  weight: number; // integer percentage, sums to 100
  label: string;
  shortDesc: string;
  boundaryRule: string;
  bars: Record<BarsGrade, string>;
}

export const CORE_EVALUATION_DIMENSIONS: EvaluationDimensionDef[] = [
  {
    key: "problem_logic",
    code: "D1",
    layer: "fundamental",
    weight: 30,
    label: "问题界定与逻辑严密性",
    shortDesc: "想得清不清、推得对不对（第一性原理、假设收敛、逻辑与边界无漏洞）",
    boundaryRule:
      "只看对模糊需求的本质界定、假设收敛与核心逻辑/边界反例推导是否严密自洽；不看代码如何分模块或用了什么工具。",
    bars: {
      L1: "0-49：未理解问题本质或交付偏题；核心逻辑存在明显错误、边界自相矛盾，直接照搬模糊题面。",
      L2: "50-69：覆盖显式主流程逻辑，但对刻意留白处未作假设收敛，漏掉多个隐蔽逻辑边界。",
      L3: "70-84：从第一性原理清晰界定目标、非目标与关键假设；核心逻辑与隐蔽边界严密自洽，文档口径与代码一致。",
      L4: "85-100：迅速拆解出 MECE 问题层次并抓住核心不变量，主动预判并严密处理极易遗漏的逻辑反例。",
    },
  },
  {
    key: "abstraction_structure",
    code: "D2",
    layer: "fundamental",
    weight: 25,
    label: "抽象建模与结构品位",
    shortDesc: "切得准不准、干不干净（领域建模、不变量与变化点隔离、拒绝面条与空壳层）",
    boundaryRule:
      "只看数据模型、职责边界、目录与表达的结构品位；不看性能运维取舍或 AI 提示词手法。",
    bars: {
      L1: "0-49：面条式巨型脚本，或照搬无关设计模式/重型模板堆叠大量空壳抽象与死代码。",
      L2: "50-69：有基本函数与文件拆分，但核心领域逻辑与 IO/存储/界面仍明显耦合，命名与职责偏模糊。",
      L3: "70-84：领域数据模型简洁直观，核心规则与外围交互/持久化清晰解耦，目录、代码与说明层次分明。",
      L4: "85-100：精准捕捉不变量与变化点，抽象极度克制且富有品位，新增规则或格式几乎无需侵入主干。",
    },
  },
  {
    key: "systems_judgment",
    code: "D3",
    layer: "fundamental",
    weight: 25,
    label: "系统全局观与架构判断",
    shortDesc: "看得全不全、选得值不值、能否跨层端到端闭环（通才视野、克制选型、容错恢复）",
    boundaryRule:
      "只看多重约束下的克制选型、状态一致性、异常恢复、规模退化及跨层端到端闭环意识（抵抗过度设计与窄工种画地为牢）；不看局部语法。",
    bars: {
      L1: "0-49：选型严重失配约束（重型框架难以启动）或窄工种画地为牢（只写半截内存代码不管运行/交互/恢复），遇脏数据即崩。",
      L2: "50-69：选型可用且有基础报错与存储，但局限于单一惯性栈，对跨层衔接、异常恢复或规模退化缺少系统考量。",
      L3: "70-84：具备良好技术广度与端到端闭环意识，选型克制零摩擦，合理打通数据、核心逻辑、持久化恢复与可用交互并交代取舍。",
      L4: "85-100：通才架构师全局直觉，跨域视野开阔且务实，主动划定故障/性能/安全边界并清晰说明演进前提。",
    },
  },
  {
    key: "ai_verification",
    code: "D4",
    layer: "craft",
    weight: 20,
    label: "AI 协同与验证执行",
    shortDesc: "怎么驾驭工具把判断落地并验实（上下文约束、审查纠偏幻觉、测试闭环与认知所有权）",
    boundaryRule:
      "只看与 AI 的交互约束、审查清理 AI 幻觉/冗余及测试/演示验证执行；权重刻意封顶 20%，防止工具技巧或公司 Skill 掩盖根本能力短板。",
    bars: {
      L1: "0-49：整段盲贴、报错即整段丢回循环碰运气，残留明显 AI 幻觉代码/无关文件，缺乏有效验证。",
      L2: "50-69：借助 AI 跑通主流程，但基本顺从 AI 首次方案，较少主动约束架构、清理冗余或补边界测试。",
      L3: "70-84：先给结构化上下文与约束再分步实现，主动清理 AI 冗余并修复 AI 盲区，配合针对性测试与清晰演示闭环。",
      L4: "85-100：像 Tech Lead 指挥初级工程师一样高杠杆运用 AI，主动用反例暴露并根因级纠偏模型错误，交付物干净可控。",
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
  minD2D3Each: number;
  minD4: number;
  requireOneFundamentalAtLeast?: number;
}

export const LEVEL_THRESHOLDS: Record<TargetLevel, LevelThresholdConfig> = {
  mid: {
    id: "mid",
    label: "初中级工程师",
    subtitle: "P5-P6 / L3-L4 · 重逻辑严密与稳健落地",
    minWeightedTotal: 68,
    strongYesMinTotal: 80,
    minD1: 70,
    minD2D3Each: 60,
    minD4: 60,
  },
  senior: {
    id: "senior",
    label: "高级工程师",
    subtitle: "P7 / L5 · 根本能力三项均衡且有亮点",
    minWeightedTotal: 75,
    strongYesMinTotal: 84,
    minD1: 70,
    minD2D3Each: 70,
    minD4: 65,
    requireOneFundamentalAtLeast: 80,
  },
  staff: {
    id: "staff",
    label: "资深 / 架构师",
    subtitle: "P8+ / L6+ · 根本思维一票决定（均 ≥80）",
    minWeightedTotal: 82,
    strongYesMinTotal: 88,
    minD1: 80,
    minD2D3Each: 80,
    minD4: 65,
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
  fundamentalScore: number; // weighted average across D1/D2/D3 (0-100)
  craftScore: number; // D4 score (0-100)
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
  const d1 = clamp(params.scores.problem_logic);
  const d2 = clamp(params.scores.abstraction_structure);
  const d3 = clamp(params.scores.systems_judgment);
  const d4 = clamp(params.scores.ai_verification);

  const weightedScore = Math.round(d1 * 0.3 + d2 * 0.25 + d3 * 0.25 + d4 * 0.2);
  const fundamentalScore = Math.round((d1 * 0.3 + d2 * 0.25 + d3 * 0.25) / 0.8);
  const craftScore = d4;

  const grades: Record<CoreDimensionKey, BarsGrade> = {
    problem_logic: scoreToBarsGrade(d1),
    abstraction_structure: scoreToBarsGrade(d2),
    systems_judgment: scoreToBarsGrade(d3),
    ai_verification: scoreToBarsGrade(d4),
  };

  const levelCfg = LEVEL_THRESHOLDS[params.targetLevel] || LEVEL_THRESHOLDS.senior;
  const levelGapReasons: string[] = [];
  if (weightedScore < levelCfg.minWeightedTotal) {
    levelGapReasons.push(`加权总分 ${weightedScore} 低于${levelCfg.label}门槛（≥${levelCfg.minWeightedTotal}）`);
  }
  if (d1 < levelCfg.minD1) {
    levelGapReasons.push(`D1 问题界定与逻辑严密性 ${d1} 低于门槛（≥${levelCfg.minD1}）`);
  }
  if (d2 < levelCfg.minD2D3Each) {
    levelGapReasons.push(`D2 抽象建模与结构品位 ${d2} 低于门槛（≥${levelCfg.minD2D3Each}）`);
  }
  if (d3 < levelCfg.minD2D3Each) {
    levelGapReasons.push(`D3 系统全局观与架构判断 ${d3} 低于门槛（≥${levelCfg.minD2D3Each}）`);
  }
  if (d4 < levelCfg.minD4) {
    levelGapReasons.push(`D4 AI 协同与验证执行 ${d4} 低于门槛（≥${levelCfg.minD4}）`);
  }
  if (
    levelCfg.requireOneFundamentalAtLeast &&
    Math.max(d1, d2, d3) < levelCfg.requireOneFundamentalAtLeast
  ) {
    levelGapReasons.push(
      `D1/D2/D3 根本能力中尚未有一项达到亮点线（≥${levelCfg.requireOneFundamentalAtLeast}）`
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

  const weakFundamentalCount = [d1, d2, d3].filter((v) => v < 55).length;
  if (d1 < 50 || weakFundamentalCount >= 2) {
    triggeredRedLines.push({
      code: "R2",
      title: "R2 · 根本思维能力失守（一票否决）",
      detail: `D1=${d1}, D2=${d2}, D3=${d3}（触发 D1<50 或两项以上根本能力<55），不可靠 D4 工具分拉高过线。`,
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

  // Deterministic final recommendation resolution
  let finalRecommendation: "STRONG_YES" | "YES" | "NEEDS_REVIEW" | "NO";
  const hasR1 = triggeredRedLines.some((r) => r.code === "R1");
  const hasR2 = triggeredRedLines.some((r) => r.code === "R2");
  const hasR3 = triggeredRedLines.some((r) => r.code === "R3");
  const hasR4 = triggeredRedLines.some((r) => r.code === "R4");

  if (hasR1) {
    finalRecommendation = "NO";
  } else if (hasR4) {
    // Missing evidence: never auto-pass; only NO if R2 clearly failed on submitted code, else NEEDS_REVIEW
    finalRecommendation = hasR2 && params.modelRecommendation === "NO" ? "NO" : "NEEDS_REVIEW";
  } else if (hasR2) {
    finalRecommendation = "NO";
  } else if (hasR3) {
    finalRecommendation = "NEEDS_REVIEW";
  } else if (levelPassed && weightedScore >= levelCfg.strongYesMinTotal && Math.min(d1, d2, d3) >= 75) {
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

// Backward-compatible Chinese labels for v2.1 4-dim MECE + legacy 6-dim/4-dim reports
export const DIMENSION_LABEL_MAP: Record<string, string> = {
  ...Object.fromEntries(CORE_EVALUATION_DIMENSIONS.map((d) => [d.key, `${d.code}. ${d.label}`])),
  // Legacy v1/v0 keys
  logic: "逻辑性（旧版维度）",
  architecture_decision: "架构决策能力（旧版维度）",
  abstraction: "抽象能力（旧版维度）",
  systems_thinking: "系统化思维（旧版维度）",
  structured_thinking: "结构化思维（旧版维度）",
  ai_collaboration: "AI 协同能力（旧版维度）",
  delivery: "任务交付与问题解决（旧版维度）",
  engineering_quality: "工程质量与架构判断（旧版维度）",
  verification: "边界意识与验证习惯（旧版维度）",
};

export const DIMENSION_META_MAP: Record<string, EvaluationDimensionDef> = Object.fromEntries(
  CORE_EVALUATION_DIMENSIONS.map((d) => [d.key, d])
);
