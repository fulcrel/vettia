export interface EvaluationDimensionDef {
  key:
    | "logic"
    | "architecture_decision"
    | "abstraction"
    | "systems_thinking"
    | "structured_thinking"
    | "ai_collaboration";
  label: string;
  shortDesc: string;
  rubricGuide: string;
}

export const CORE_EVALUATION_DIMENSIONS: EvaluationDimensionDef[] = [
  {
    key: "logic",
    label: "逻辑性",
    shortDesc: "推理严密、假设与实现自洽、无边界漏洞",
    rubricGuide:
      "检查核心算法/状态流转/边界判断是否严谨，文档假设与实际代码是否一致，有无逻辑漏洞、自相矛盾或拍脑袋特判。",
  },
  {
    key: "architecture_decision",
    label: "架构决策能力",
    shortDesc: "基于约束做选型与权衡，拒绝盲目套模板",
    rubricGuide:
      "检查技术选型、模块边界、数据与状态所有权是否契合问题约束与成本，是否能克制复杂度（反模式：用重型框架或微服务套简单工具，或盲从 AI 过度设计）。",
  },
  {
    key: "abstraction",
    label: "抽象能力",
    shortDesc: "识别变化与不变量，提炼恰当模型与契约",
    rubricGuide:
      "检查是否把核心领域概念、不变量与易变细节做了恰当隔离与接口抽象——既不是 500 行面条脚本，也没有为了形式主义堆砌无意义的空壳抽象层。",
  },
  {
    key: "systems_thinking",
    label: "系统化思维",
    shortDesc: "全局视角覆盖异常恢复、持久化、并发与退化",
    rubricGuide:
      "检查是否跳出局部正常路径（happy path），考虑了数据一致性、异常输入防御、持久化/重启恢复、大规模数据性能退化及端到端闭环。",
  },
  {
    key: "structured_thinking",
    label: "结构化思维",
    shortDesc: "拆解模糊需求、主次分明、代码与表达清晰",
    rubricGuide:
      "检查面对刻意留白的模糊需求时，能否分层拆解子问题、界定目标与非目标、清晰组织目录结构、README 说明与自测验证。",
  },
  {
    key: "ai_collaboration",
    label: "AI 协同能力",
    shortDesc: "结构化引导、审查纠偏与验证闭环",
    rubricGuide:
      "结合录屏/关键帧、代码痕迹与复盘说明，评估其是否先收敛上下文再引导 AI、能否识别并修正 AI 幻觉与冗余代码、是否真正掌握产出并建立验证闭环；若缺少过程录像/截图须如实说明证据受限。",
  },
];

// Backward-compatible Chinese labels for both the 6 core dimensions and legacy 4-dim reports
export const DIMENSION_LABEL_MAP: Record<string, string> = {
  ...Object.fromEntries(CORE_EVALUATION_DIMENSIONS.map((d) => [d.key, d.label])),
  delivery: "任务交付与问题解决（旧维度）",
  engineering_quality: "工程质量与架构判断（旧维度）",
  verification: "边界意识与验证习惯（旧维度）",
};

export const DIMENSION_SHORT_DESC_MAP: Record<string, string> = Object.fromEntries(
  CORE_EVALUATION_DIMENSIONS.map((d) => [d.key, d.shortDesc])
);
