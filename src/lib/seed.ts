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
    hidden_rubric: `【仅面试官与 AI 评审可见，按六大核心能力评估】

1. 逻辑性：
   - 首尾相接时间段（如 10:00-11:00 与 11:00-12:00）是否被误判冲突？跨午夜/跨天日程区间计算是否严密？
   - 撤销（Undo）后执行新写操作时，是否正确清空重做栈（Redo Stack）？
2. 架构决策能力：
   - 选型与复杂度是否匹配“本地轻量工具”定位？是否拒绝了 AI 动辄引入重型数据库/微服务的过度设计？
3. 抽象能力：
   - 是否将时间区间/冲突规则、命令/快照撤销机制、持久化存储与展示层做了恰当抽象隔离，而非全部耦合在 UI 或单一函数里？
4. 系统化思维：
   - 是否覆盖重启恢复、损坏的本地存储文件容错、非法时间输入防御以及冲突后的可操作建议（如推荐空闲时段）？
5. 结构化思维：
   - 面对留白需求能否清晰界定假设、组织模块目录并在 README 给出可复现说明？
6. AI 协同能力：
   - 是否先理清边界再引导 AI、补充针对边界的单元测试、清理 AI 幻觉/冗余代码并能在演示中自证理解？`,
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
    hidden_rubric: `【仅面试官与 AI 评审可见，按六大核心能力评估】

1. 逻辑性：
   - 重复行去重口径、分位数（P95/P99）计算、异常窗口判定规则是否前后自洽且数学严谨？
2. 架构决策能力：
   - 面对大日志（10 万行以上）是否作出流式处理与合理内存结构的决策，而非一次性全量加载导致 OOM？
3. 抽象能力：
   - 是否将“多格式解析器、清洗与坏行隔离、指标聚合器、异常诊断规则”抽象为清晰可扩展的职责边界？
4. 系统化思维：
   - 遇到截断 JSON、负耗时、混用时区等脏数据时，是崩溃/静默吞掉，还是保留可追溯的脏行统计与行号？
5. 结构化思维：
   - 是否构造了有代表性的脏数据样本，并在 README 中结构化说明统计口径、运行方式与已知局限？
6. AI 协同能力：
   - 是否针对解析容错和统计准确性编写了反例自测，而非直接信任 AI 生成的一次性脚本？`,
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
