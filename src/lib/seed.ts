import { getConfig } from "./config";
import { generateId, hashPassword } from "./crypto";
import { getDb, markSeeded, queryOne, runSql } from "./db";
import type { ChecklistItem } from "./types";

export interface BuiltinProblemSpec {
  slug: string;
  title: string;
  summary: string;
  duration_minutes: number;
  checklist: ChecklistItem[];
  description_md: string;
  hidden_rubric: string;
}

export const DEFAULT_PROBLEMS: BuiltinProblemSpec[] = [
  {
    slug: "smart-schedule-tool",
    title: "团队日程冲突治理与撤销工具（通用工程 · 状态与不变量）",
    summary:
      "适合全栈/前端/后端/客户端通用岗位。考察面对留白需求时的边界收敛、状态历史一致性、原子持久化与反例自测。",
    duration_minutes: 60,
    checklist: [
      { id: "c1", label: "演示新增、改期、删除主流程及重启/刷新后的数据持久表现", required: true },
      { id: "c2", label: "现场演示至少 3 个你自己识别出的隐蔽边界或异常输入场景", required: true },
      { id: "c3", label: "展示自动化测试或反例验证，证明核心规则无回归", required: true },
      { id: "c4", label: "口述或在 README 中说明：核心假设、修正过 AI 的哪处问题、已知局限", required: false },
    ],
    description_md: `## 背景

团队日常排期中经常出现“多人会议撞车、临时改期误删、想回退刚才几步操作却找不回”的问题。

请使用你最熟悉的任意编程语言、形态（CLI / 本地 Web / 桌面工具均可）与 AI 工具，在本地实现一个**可实际使用的轻量排期管理小工具**，无需线上部署，本地跑通即可。

## 基本期望

1. 管理日常排期，并在程序重启或页面刷新后保留本地数据。
2. 在新增或调整排期时，识别参会人时间冲突，并给出可操作的应对建议。
3. 支持对误操作进行连续回退（Undo）与恢复（Redo）。

## 刻意留白说明

本需求未穷举所有时间边界、异常输入、数据损坏与交互细节。请按你的工程判断自行收敛合理假设，并在 \`README.md\` 中写清运行命令、核心假设与已知局限。

## 结束前录屏演示

请预留 3~5 分钟，在录屏中现场演示主流程及你自己构造的边界/异常用例，然后上传代码压缩包。`,
    hidden_rubric: `【仅面试官与 AI 评审可见 · 40/40/20 三维正交区分标尺】

- D1 思维与问题定义（40%，根本能力 — L2 vs L3/L4 核心分水岭）：
  1) [AI 初版高频坑] 首尾相接区间（如 10:00-11:00 与 11:00-12:00）是否采用半开区间 [start, end)？用 <= 误报冲突属于典型 L1/L2 盲区。
  2) [AI 初版高频坑] Undo 回退一步后执行新的写操作时，是否正确清空 Redo 栈？未清空会导致状态历史分叉错乱。
  3) 跨午夜/跨天排期、end <= start、空标题、同一会议修改自身时间（不能与自己冲突）是否逻辑严密且与 README 口径自洽？
  4) L4 区分点：冲突替代建议槽位是否二次检查“顺延后的新时间槽会不会撞上该参会人的下一场已有会议”？
- D2 架构与系统设计（40%，根本能力 · 含通才端到端闭环）：
  1) 核心排期/历史状态机与本地持久化、交互入口是否解耦清晰（避免 500 行面条脚本，也避免为小工具强上重型框架）？
  2) 持久化是否考虑异常防损（如 tmp 写后原子 rename、JSON 损坏时的报错/备份恢复），而非覆盖写导致断电变空文件？
  3) 冲突建议是否真正“可操作”（例如返回具体空闲时段或一键改期），而非只打印一句“有冲突”？
- D3 AI 协同与落地验证（20%，工具与执行）：
  1) 是否针对上述隐蔽边界编写了高信号反例测试，而非只测“成功添加一条会议”的快乐路径？
  2) 是否清理了 AI 生成的冗余依赖、死代码与注释废话，演示时能清楚解释状态设计与修正过的 AI 缺陷？`,
  },
  {
    slug: "dirty-log-analyzer",
    title: "线上混乱日志诊断与异常定位工具（后端/数据/SRE · 脏数据与有界内存）",
    summary:
      "适合后端/数据/SRE/AI 工程岗位。考察面对混乱异构日志时的口径严谨性、流式有界内存决策与不静默吞错的容错意识。",
    duration_minutes: 60,
    checklist: [
      { id: "d1", label: "使用自己构造的含多种真实脏数据的样本日志，本地跑通诊断输出", required: true },
      { id: "d2", label: "演示工具如何定位异常时段并显式暴露脏行，而非崩溃或静默忽略", required: true },
      { id: "d3", label: "展示较大日志体量下的运行表现，并说明内存/精度取舍", required: true },
      { id: "d4", label: "口述或在 README 中说明：指标/去重口径、修正过 AI 的地方与局限", required: false },
    ],
    description_md: `## 背景

线上排查故障时，拿到的接口日志往往非常混乱：既有新服务的结构化 JSON 日志，也有老服务的纯文本日志，还夹杂着半截截断行、异常字段、重复采集行和不同时区的时间戳。

请使用任意编程语言与 AI 工具，在本地实现一个**日志清洗、服务健康度统计与异常时段定位工具**（CLI 或本地 Web 均可），本地跑通即可。

## 基本期望

1. 自己构造一份足够贴近真实线上混乱场景的测试日志（含正常与异常时段）用于验证与演示。
2. 容错解析混合格式日志，输出有价值的健康度指标与异常诊断结论，且不能悄悄吞掉无法解析的脏数据。
3. 考虑真实排障时日志文件较大的情况，保证工具在有限内存下可用。

## 刻意留白说明

具体健康度指标口径、去重规则、异常窗口判定方法与输出格式由你自行定义，请在 \`README.md\` 中交代口径假设、运行命令与局限。`,
    hidden_rubric: `【仅面试官与 AI 评审可见 · 40/40/20 三维正交区分标尺】

- D1 思维与问题定义（40%，根本能力 — L2 vs L3/L4 核心分水岭）：
  1) [AI 初版高频坑] 延迟统计是否只算平均值（masking tail spikes），还是明确选用 P95/P99 等长尾分位数并给出合理异常窗口判定口径？
  2) [AI 初版高频坑] 不同时区时间戳（如 UTC Z、+08:00、无时区老日志）是否统一归一化到基准时间戳再做窗口切分？直接按字符串比较属于典型缺陷。
  3) 重复采集行去重口径是否清晰（如基于 request_id 或核心元组），负耗时/缺失状态码等语义脏数据是否被识别而非混入合法统计？
  4) 自造样本日志是否真包含截断 JSON、乱序/跨时区、重复行与突刺故障窗口，而非 10 行干净理想数据？
- D2 架构与系统设计（40%，根本能力 · 含通才端到端闭环）：
  1) [AI 初版高频坑] 是否采用流式逐行读取 + 有界内存聚合（或显式说明分位数近似算法如直方图/水库抽样/t-digest 及内存边界）？直接整文件 readFileSync 全部塞数组会在大日志下 OOM。
  2) 遇到坏行时是否隔离计数、保留采样行号/原因并输出脏行占比（既不崩也不静默 catch 吞掉）？
  3) 解析器（多格式适配）、脏行隔离、窗口聚合与诊断报告生成是否职责清晰，输出对值班工程师一眼可读？
- D3 AI 协同与落地验证（20%，工具与执行）：
  1) 是否包含针对混合时区、坏行隔离、分位数正确性与大样本性能的针对性测试/压测？
  2) 代码是否干净克制，未盲目引入臃肿第三方框架或留存未使用的 AI 生成脚手架？`,
  },
  {
    slug: "webhook-outbox-relay",
    title: "不可靠网络下的事件可靠投递器（后端/分布式 · 幂等、退避与崩后恢复）",
    summary:
      "适合后端/分布式/中间件/全栈岗位。考察异步可靠投递、进程崩溃恢复、4xx/5xx 故障分流、幂等键与防队头阻塞的系统思维。",
    duration_minutes: 60,
    checklist: [
      { id: "w1", label: "内置或附带一个可模拟故障的本地 Mock 下游（超时、5xx、4xx、限流）并跑通投递", required: true },
      { id: "w2", label: "现场演示：投递中途强杀进程再重启，未完成事件自动续传且不丢失", required: true },
      { id: "w3", label: "展示针对幂等键、退避重试与死信队列的验证用例", required: true },
      { id: "w4", label: "口述或在 README 中说明：语义保证（At-Least-Once 等）、取舍与修正过的 AI 问题", required: false },
    ],
    description_md: `## 背景

业务系统产生关键事件（如订单支付成功、告警触发）后，需要通过 HTTP Webhook 通知多个外部下游服务。但外部下游随时可能出现超时、偶发 5xx、拒绝请求（4xx）或限流，而投递进程本身也可能随时重启。

请使用任意编程语言与 AI 工具，在本地实现一个**可靠的事件投递器（Outbox / Webhook Relay）**及用于演示的本地模拟下游，无需部署外部中间件，本地跑通即可。

## 基本期望

1. 接收业务事件并可靠投递到目标 URL，即使投递进程在中途被强杀重启，未成功事件也不会丢失。
2. 面对下游不稳定（慢响应、间歇失败、永久报错等）时，系统能稳健应对而不把自己或下游拖垮。
3. 提供查看投递状态、排查失败事件与人工重放的能力（CLI / HTTP API / 简易页面均可）。

## 刻意留白说明

重试策略、并发与公平性、幂等约定、永久失败处理及存储方式由你自行收敛，请在 \`README.md\` 中写清语义保证、核心取舍与已知局限。`,
    hidden_rubric: `【仅面试官与 AI 评审可见 · 40/40/20 三维正交区分标尺】

- D1 思维与问题定义（40%，根本能力 — L2 vs L3/L4 核心分水岭）：
  1) [AI 初版高频坑] 是否正确区分“可重试故障”（网络错误、超时、429、5xx）与“不可重试业务错误”（400/401/403/404 等 4xx）？对 4xx 盲目重试属于典型工程认知盲区。
  2) [AI 初版高频坑] 下游响应超时但实际已处理成功时，重试如何防止重复执行？是否设计了稳定的事件 ID / Idempotency-Key 并在 README 诚实界定 At-Least-Once 语义？
  3) 状态机流转是否严密（PENDING -> IN_FLIGHT -> DELIVERED / RETRY_WAIT / DEAD_LETTER），进程重启后卡死在 IN_FLIGHT 的租约/超时事件能否被回收重投？
- D2 架构与系统设计（40%，根本能力 · 含通才端到端闭环）：
  1) [AI 初版高频坑] 是否用持久化存储（SQLite / WAL 文件等）承载待投递队列与下次重试时间？用内存数组 + setTimeout 一重启全丢属于 L1/L2 典型缺陷。
  2) 重试是否包含指数退避 + 随机抖动（Exponential Backoff + Jitter）与最大重试上限 -> 死信队列（DLQ）及重放入口？
  3) L4 区分点：是否考虑单下游故障时的隔离/限流（避免一个慢下游拖死整个 Worker 队列的 Head-of-Line Blocking），以及每次请求显式设置连接/读取超时防止协程/连接泄漏？
- D3 AI 协同与落地验证（20%，工具与执行）：
  1) 是否构造了逼真的故障 Mock 下游（涵盖超时、500、400、429）并真实演示了“强杀重启恢复”和 DLQ 重放？
  2) 是否避免照搬臃肿框架或留下竞态锁漏洞，对并发拉取/状态更新的原子性有清晰认识？`,
  },
  {
    slug: "ledger-reconciliation-engine",
    title: "多渠道资金对账与差错定位引擎（商业化/交易/数据 · 精度与可审计性）",
    summary:
      "适合后端/交易商业化/数据/全栈岗位。考察金融级精确计算、跨渠道多维差错分类、T+1 跨日挂账边界与可审计输出能力。",
    duration_minutes: 60,
    checklist: [
      { id: "l1", label: "构造双边/多渠道含典型差错的样本账单，本地跑通对账并输出差错报告", required: true },
      { id: "l2", label: "现场演示至少 4 类不同差错的精准识别（含跨日/退款/精度/重复流水场景）", required: true },
      { id: "l3", label: "展示核心金额计算与差错归因逻辑的自动化单元测试", required: true },
      { id: "l4", label: "口述或在 README 中说明：精度方案、对账口径、差错处置建议与局限", required: false },
    ],
    description_md: `## 背景

业务每天会产生内部订单流水，同时也会收到支付渠道（如微信/支付宝/Stripe 等）导出的结算对账单。两份账单在字段格式、时间戳、退款表达和到账节奏上并不完全一致，人工核对极易遗漏长款、短款和金额偏差。

请使用任意编程语言与 AI 工具，在本地实现一个**自动化对账与差错定位工具**（CLI 或本地 Web 均可），并自造贴近真实的双边测试账单在本地跑通。

## 基本期望

1. 读取内部账单与外部渠道账单，自动完成核对并产出清晰的对账汇总与逐笔差错明细。
2. 差错报告应能帮助研发或财务快速定位问题根因，而不是只丢出一堆“匹配失败”的编号。
3. 保证金额计算精确无误差，且对重复运行、脏数据或异常退款记录有稳健处理。

## 刻意留白说明

账单格式、币种/小数精度方案、差错分类体系、时间窗口容忍度与人工核销/导出形态由你自行设计，请在 \`README.md\` 中说明口径假设与已知局限。`,
    hidden_rubric: `【仅面试官与 AI 评审可见 · 40/40/20 三维正交区分标尺】

- D1 思维与问题定义（40%，根本能力 — L2 vs L3/L4 核心分水岭）：
  1) [AI 初版高频坑] 金额计算是否坚决杜绝二进制浮点数（float/double）直接相加减，而是统一转为最小货币整数单位（分/cents）或定点数（Decimal/BigInt）？用 float 算钱属于严重工程意识缺失。
  2) [AI 初版高频坑] 差错分类是否停留在粗糙的“左有右无 / 右有左无”，还是清晰区分：单边长款、单边短款、金额偏差（含手续费/净额口径差异）、状态不一致（我方失败但渠道已扣款）、重复记账（同一流水号出现多次）？
  3) 退款/冲正场景的方向符号是否严密（净额守恒校验），是否识别出跨日切账（T+1 边界 23:59:58 vs 次日 00:00:03）造成的伪单边差错（挂起待次日复核而非直接误报资损）？
- D2 架构与系统设计（40%，根本能力 · 含通才端到端闭环）：
  1) 渠道账单解析适配层（异构 CSV/JSON 归一化为标准内部模型）与核心对账规则引擎、差错报告导出是否解耦，便于未来接入第 3 个支付渠道？
  2) 是否具备可审计与幂等意识：汇总账目满足“总笔数与总金额平衡校验（守恒等式）”，重复跑同一批次不产生脏累计，脏行有独立错误清单可追溯？
  3) 输出报告是否真正面向排障与财务（按风险等级排序、给出差异额和建议排查方向），而非打印难以阅读的原始 JSON？
- D3 AI 协同与落地验证（20%，工具与执行）：
  1) 是否构造了包含 0.1+0.2 精度陷阱、重复单号、跨日边界、部分退款与状态错配的对抗性测试用例并全绿通过？
  2) 演示过程清晰自洽，能解释为什么选用当前精度与匹配策略，而非照念 AI 代码？`,
  },
  {
    slug: "feature-flag-rule-engine",
    title: "灰度发布与规则求值引擎（全栈/平台/架构 · 确定性分桶与变更防事故）",
    summary:
      "适合全栈/平台工程/前端/架构师岗位。考察规则 DSL 抽象、确定性一致性分桶、变更前 Dry-Run 影响评估、故障安全降级与一键回滚。",
    duration_minutes: 60,
    checklist: [
      { id: "f1", label: "演示创建/编辑规则（白名单、属性条件、百分比灰度）并对不同用户上下文实时求值", required: true },
      { id: "f2", label: "演示变更防事故机制：发布前影响评估（Dry-Run/Diff）与错误发布后的一键回滚", required: true },
      { id: "f3", label: "展示针对确定性分桶、规则冲突优先级与坏配置降级的自动化测试", required: true },
      { id: "f4", label: "口述或在 README 中说明：分桶哈希与加盐设计、求值优先级及修正过的 AI 问题", required: false },
    ],
    description_md: `## 背景

线上新功能发布时，团队希望先对内部白名单、特定地区/版本用户或 10% 流量放量验证，同时最怕“手滑改错一条规则导致全量线上事故，或者同一用户刷新页面一会儿命中新功能、一会儿又退回老功能”。

请使用任意编程语言与 AI 工具，在本地实现一个**轻量灰度开关与规则求值系统**（本地 Web 控制台 + 求值接口，或 CLI + 本地服务均可），本地跑通即可。

## 基本期望

1. 支持管理多个特性开关（Feature Flag）与复合条件规则（如白名单、用户属性匹配、按比例放量），并根据用户上下文返回求值结果及命中原因。
2. 保证同一用户在规则不变时体验稳定，并避免多个独立灰度实验之间互相串流量。
3. 为规则变更提供防事故保护（如发布前预览影响、历史版本追踪与快速回滚），并确保异常配置不会拖垮调用方。

## 刻意留白说明

规则数据结构（DSL）、优先级约定、分桶算法、持久化与交互形态由你自行设计，请在 \`README.md\` 中写清设计取舍、运行方法与已知局限。`,
    hidden_rubric: `【仅面试官与 AI 评审可见 · 40/40/20 三维正交区分标尺】

- D1 思维与问题定义（40%，根本能力 — L2 vs L3/L4 核心分水岭）：
  1) [AI 初版高频坑] 百分比灰度是否采用确定性哈希分桶（如 hash(salt + flagKey + userId) % 10000）？使用 Math.random() 导致同一用户刷新横跳，或不加 flagKey/salt 导致所有 10% 灰度实验永远命中同一批倒霉用户，属于典型 L1/L2 缺陷。
  2) [AI 初版高频坑] 规则优先级与冲突语义是否唯一确定（例如：总开关关闭 > 黑名单/禁用 > 显式白名单 > 有序条件规则 > 百分比放量 > 安全默认值）？且求值返回可解释的 reason（命中了哪条规则/哪个分桶）。
  3) 边界场景是否考虑周全：用户上下文缺失关键字段（如没传 appVersion 或 userId）、版本号比较（semver 1.10.0 > 1.2.0 而非字典序字符串比较）、0% 与 100% 边界闭区间处理。
- D2 架构与系统设计（40%，根本能力 · 含通才端到端闭环）：
  1) 规则求值引擎（纯函数、无副作用、易单测）与配置版本存储/管理交互层是否清晰解耦？
  2) [防事故核心] 是否实现不可变版本快照（或审计历史）+ 一键回滚 + 变更前 Dry-Run / 样本人群影响预估（展示这次修改会让多少测试样本从 false 变 true）？
  3) [安全降级] 面对损坏配置、非法操作符或坏正则表达式时，求值链路是否 Fail-Safe（安全回退到 fallback 默认值并记录诊断错误，绝不抛未捕获异常打崩业务）？
- D3 AI 协同与落地验证（20%，工具与执行）：
  1) 是否针对分桶稳定性、跨实验去相关性（不同 flag 加盐分布不同）、版本号对比、坏配置降级和版本回滚编写了高质量自动化测试？
  2) 交付物边界克制、无过度抽象与死代码，现场演示逻辑流畅、能讲清架构取舍？`,
  },
];

export function ensureSeeded(): void {
  getDb();
  if (markSeeded()) return;

  const now = new Date().toISOString();
  for (const item of DEFAULT_PROBLEMS) {
    // Insert any missing built-in problem by unique slug (handles both fresh DB and upgrading existing DBs)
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

    // Backfill hidden_rubric if an existing default seeded problem has an empty rubric
    runSql(
      `UPDATE problems
       SET hidden_rubric = ?
       WHERE slug = ? AND (hidden_rubric IS NULL OR hidden_rubric = '')`,
      item.hidden_rubric,
      item.slug
    );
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
