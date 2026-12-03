import { getConfig } from "./config";
import { generateId, hashPassword } from "./crypto";
import { getDb, markSeeded, queryOne, runSql } from "./db";
import type { ChecklistItem } from "./types";

const DEFAULT_PROBLEMS: Array<{
  slug: string;
  title: string;
  summary: string;
  duration_minutes: number;
  checklist: ChecklistItem[];
  description_md: string;
  hidden_rubric: string;
}> = [
  {
    slug: "smart-schedule-tool",
    title: "团队日程冲突治理与撤销工具（开放实战）",
    summary: "精简背景、不剧透边界；考察候选人发现隐蔽问题、收敛假设、驾驭 AI 与自证验收的能力。",
    duration_minutes: 60,
    checklist: [
      { id: "c1", label: "演示主流程在本地真实跑通（含重启或刷新后的数据表现）", required: true },
      { id: "c2", label: "现场演示至少 2~3 个你自己识别出的关键边界或异常场景", required: true },
      { id: "c3", label: "展示测试验证方式（自动化测试或构造的反例验证）", required: true },
      { id: "c4", label: "口述或在备注中简述：你的关键取舍、修正过 AI 的哪处问题、已知局限", required: false },
    ],
    description_md: `## 背景

团队日常排期中经常出现“多人会议撞车、临时改期误删、想回退刚才几步操作却找不回”的问题。

请使用你最熟悉的任意编程语言、形态（CLI / 本地 Web / 桌面工具均可）与 AI 工具，在本地实现一个**可实际使用的轻量排期管理小工具**，不需要线上部署，本地跑通即可。

## 基本期望

1. 能管理日常排期并在本地保留数据。
2. 在新增或调整排期时，能帮助用户识别时间冲突并给出可操作的应对建议。
3. 支持对误操作进行连续回退与恢复。

## 刻意留白说明

本需求未穷举所有时间边界、异常输入与交互细节。请按你的工程判断自行收敛合理假设，并在代码仓库的 \`README.md\` 中写清运行命令、核心假设与已知局限。

## 结束前录屏演示

请在结束前预留 3~5 分钟，在录屏状态下现场演示你的程序运行效果、展示你自己构造的边界与异常用例，并上传代码压缩包。`,
    hidden_rubric: `【仅面试官与 AI 评审可见 · 按 80/20 四维 MECE 标准核查】

- D1 问题界定与逻辑严密性（30%，根本能力）：
  1) 首尾相接时间段（如 10:00-11:00 与 11:00-12:00）是否被误判冲突？跨午夜/跨天日程区间逻辑是否严密？
  2) 撤销（Undo）后执行新写操作时，是否正确清空重做栈（Redo Stack）？
  3) 对题面刻意留白的规则假设，README 口径与实际实现是否前后自洽？
- D2 抽象建模与结构品位（25%，根本能力）：
  1) 是否将时间区间/冲突规则、撤销历史模型、持久化存储与交互层做了恰当解耦，既非 600 行面条脚本，也无多余空壳抽象？
- D3 系统全局观与架构判断（25%，根本能力 · 含通才与端到端闭环）：
  1) 选型是否克制贴合本地轻量约束（反模式：为本地小工具引入重型数据库/微服务）？
  2) 是否具备跨层端到端意识（数据持久化、重启恢复、损坏本地文件容错、非法输入防御、可操作冲突建议与可用交互）而非窄工种只写半截内存代码？
- D4 AI 协同与验证执行（20%，技能工具）：
  1) 是否针对隐蔽边界编写了有意义的自测或反例验证，代码干净无残留 AI 幻觉与冗余依赖？`,
  },
  {
    slug: "dirty-log-analyzer",
    title: "线上混乱日志诊断与异常定位工具（开放实战）",
    summary: "面向后端/数据/运维/算法等通用工程岗，考察面对混乱现实时的问题定义、容错与性能取舍。",
    duration_minutes: 60,
    checklist: [
      { id: "d1", label: "使用自己构造的含真实脏数据的样本日志，在本地跑通分析并展示输出", required: true },
      { id: "d2", label: "演示工具如何定位异常时段与脏数据问题，而不是直接崩溃或静默忽略", required: true },
      { id: "d3", label: "演示较大数据量下的运行表现，并说明性能/内存取舍", required: true },
      { id: "d4", label: "口述或在备注中简述：容错策略、修正过 AI 的地方与后续优化方向", required: false },
    ],
    description_md: `## 背景

线上排查故障时，拿到的接口日志往往来源不统一：既有结构化 JSON 日志，也有老服务的纯文本日志，还夹杂着截断行、异常字段、重复采集行和不同时区时间戳。

请使用任意语言与 AI 工具，在本地实现一个**日志清洗、核心健康度统计与异常诊断工具**（CLI 或本地 Web 均可），本地跑通即可，无需部署。

## 基本期望

1. 自己构造一份足够贴近真实线上混乱场景的测试日志用于验证与演示。
2. 工具能容错解析混合日志，输出服务健康度指标与异常诊断结论，同时不能悄悄吞掉无法解析的脏数据。
3. 考虑真实排查场景下日志体量较大的情况，保证可用性。

## 刻意留白说明

具体指标口径、去重策略、异常判定规则和输出格式由你自行定义，请在 \`README.md\` 中交代口径假设与运行方法。`,
    hidden_rubric: `【仅面试官与 AI 评审可见 · 按 80/20 四维 MECE 标准核查】

- D1 问题界定与逻辑严密性（30%，根本能力）：
  1) 去重口径、分位数（P95/P99 而非仅平均值）、异常窗口判定规则是否数学严谨且与 README 假设自洽？
  2) 构造的样本日志是否真正包含截断 JSON、负耗时、混合时区与重复行，而非只测理想数据？
- D2 抽象建模与结构品位（25%，根本能力）：
  1) 是否将“多格式解析器、脏行隔离、指标聚合、异常诊断”抽象为清晰可扩展的职责边界，而非 AI 堆砌的单一长脚本？
- D3 系统全局观与架构判断（25%，根本能力 · 含通才与端到端闭环）：
  1) 面对 10 万行以上大日志是否作出流式处理与有界内存的架构决策，避免 OOM？
  2) 遇到坏行时是否保留可追溯的脏行统计与行号（不崩溃、不静默吞错），并产出易读的诊断视图/报告完成端到端闭环？
- D4 AI 协同与验证执行（20%，技能工具）：
  1) 是否编写了针对解析容错和分位数准确性的反例自测，清理了无用依赖与 AI 幻觉代码？`,
  },
];

export function ensureSeeded(): void {
  getDb();
  if (markSeeded()) return;

  const now = new Date().toISOString();
  const countRow = queryOne<{ count: number }>("SELECT COUNT(*) as count FROM problems");
  if (!countRow || countRow.count === 0) {
    for (const item of DEFAULT_PROBLEMS) {
      runSql(
        `INSERT OR IGNORE INTO problems
         (id, slug, title, summary, description_md, hidden_rubric, checklist_json, duration_minutes, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        generateId("prob"),
        item.slug,
        item.title,
        item.summary,
        item.description_md,
        item.hidden_rubric,
        JSON.stringify(item.checklist),
        item.duration_minutes,
        now,
        now
      );
    }
  } else {
    // Backfill hidden_rubric for existing default seeded problems if still empty
    for (const item of DEFAULT_PROBLEMS) {
      runSql(
        `UPDATE problems
         SET hidden_rubric = ?
         WHERE slug = ? AND (hidden_rubric IS NULL OR hidden_rubric = '')`,
        item.hidden_rubric,
        item.slug
      );
    }
  }

  const cfg = getConfig();
  if (cfg.bootstrapAdminEmail && cfg.bootstrapAdminPassword) {
    const adminCount = queryOne<{ count: number }>("SELECT COUNT(*) as count FROM admin_users");
    if (!adminCount || adminCount.count === 0) {
      runSql(
        `INSERT OR IGNORE INTO admin_users (id, email, name, password_hash, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        generateId("adm"),
        cfg.bootstrapAdminEmail.trim().toLowerCase(),
        "Admin",
        hashPassword(cfg.bootstrapAdminPassword),
        now
      );
    }
  }
}
