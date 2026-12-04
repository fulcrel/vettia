import { strToU8, zipSync } from "fflate";
import { sha256Hex } from "./crypto";
import { queryOne, runSql } from "./db";
import { evaluateRubricVerdict } from "./dimensions";
import { ensureSeeded } from "./seed";
import { storage } from "./storage";
import type { DataIntegrityReport, ProblemRecord, ProblemSnapshot, SubmissionFileEntry } from "./types";

export const DEMO_SESSION_IDS = {
  SENIOR_PASS: "sess_demo_senior_pass",
  REDLINE_NO: "sess_demo_redline_no",
} as const;

interface DemoFileSpec {
  path: string;
  language: string;
  content: string;
}

const PASS_DEMO_FILES: DemoFileSpec[] = [
  {
    path: "README.md",
    language: "markdown",
    content: `# SplitFair — Group Expense Splitter (Demo Submission)

Zero-dependency TypeScript AA expense ledger & minimum-transfer settlement tool.

## Quick Run
\`\`\`bash
npx tsx src/ledger.ts
npx vitest run
\`\`\`

## Product Scope & Key Decisions (60-min MVP)
- **Focused scope**: Cut login, receipt OCR, and FX rates to nail the core loop: add expense (equal or custom participants) -> edit/delete safely -> instant minimal settlement plan.
- **Integer-cent arithmetic**: Every amount is stored as integer \`cents\` to eliminate binary floating-point drift (\`0.1 + 0.2 !== 0.3\`).
- **Penny remainder conservation**: Splitting \`100.00\` across 3 people distributes \`33.34, 33.33, 33.33\` deterministically so net balances always sum strictly to \`0\`.
- **Crash-safe local storage**: Writes to \`.tmp\` then atomically renames, keeping a \`.bak\` fallback if JSON is corrupted.
`,
  },
  {
    path: "src/ledger.ts",
    language: "typescript",
    content: `export interface Expense {
  id: string;
  title: string;
  paidBy: string;
  amountCents: number; // strictly positive integer cents
  participants: string[];
  createdAt: string;
}

export interface SettlementTransfer {
  from: string;
  to: string;
  amountCents: number;
}

/**
 * Deterministic penny-conserving equal split:
 * e.g. 10000 cents / 3 -> [3334, 3333, 3333], sum === 10000.
 */
export function splitEquallyCents(amountCents: number, participants: string[]): Record<string, number> {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new Error("amountCents must be a positive integer");
  }
  const unique = [...new Set(participants.map((p) => p.trim()).filter(Boolean))].sort();
  if (unique.length === 0) {
    throw new Error("At least one participant is required");
  }
  const base = Math.floor(amountCents / unique.length);
  const remainder = amountCents % unique.length;
  const shares: Record<string, number> = {};
  unique.forEach((member, idx) => {
    shares[member] = base + (idx < remainder ? 1 : 0);
  });
  return shares;
}

export function computeNetBalances(expenses: Expense[]): Record<string, number> {
  const net: Record<string, number> = {};
  const add = (m: string, delta: number) => {
    net[m] = (net[m] ?? 0) + delta;
  };
  for (const exp of expenses) {
    const shares = splitEquallyCents(exp.amountCents, exp.participants);
    add(exp.paidBy, exp.amountCents);
    for (const [member, share] of Object.entries(shares)) {
      add(member, -share);
    }
  }
  return net;
}

/** Greedy settlement minimizing transfer count while preserving exact cent conservation. */
export function computeMinTransfers(expenses: Expense[]): SettlementTransfer[] {
  const net = computeNetBalances(expenses);
  const debtors: Array<{ member: string; cents: number }> = [];
  const creditors: Array<{ member: string; cents: number }> = [];

  for (const [member, balance] of Object.entries(net)) {
    if (balance < 0) debtors.push({ member, cents: -balance });
    else if (balance > 0) creditors.push({ member, cents: balance });
  }
  debtors.sort((a, b) => b.cents - a.cents || a.member.localeCompare(b.member));
  creditors.sort((a, b) => b.cents - a.cents || a.member.localeCompare(b.member));

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].cents, creditors[j].cents);
    if (pay > 0) {
      transfers.push({ from: debtors[i].member, to: creditors[j].member, amountCents: pay });
    }
    debtors[i].cents -= pay;
    creditors[j].cents -= pay;
    if (debtors[i].cents === 0) i++;
    if (creditors[j].cents === 0) j++;
  }
  return transfers;
}
`,
  },
  {
    path: "src/storage.ts",
    language: "typescript",
    content: `import fs from "node:fs";
import path from "node:path";
import type { Expense } from "./ledger";

export function saveExpensesAtomic(filePath: string, expenses: Expense[]): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = \`\${filePath}.tmp\`;
  const bakPath = \`\${filePath}.bak\`;

  if (fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, bakPath);
  }
  fs.writeFileSync(tmpPath, JSON.stringify({ version: 1, expenses }, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

export function loadExpensesResilient(filePath: string): { expenses: Expense[]; recoveredFromBackup: boolean } {
  const tryRead = (p: string): Expense[] | null => {
    if (!fs.existsSync(p)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as { expenses?: Expense[] };
      return Array.isArray(parsed.expenses) ? parsed.expenses : null;
    } catch {
      return null;
    }
  };
  const primary = tryRead(filePath);
  if (primary) return { expenses: primary, recoveredFromBackup: false };
  const backup = tryRead(\`\${filePath}.bak\`);
  if (backup) return { expenses: backup, recoveredFromBackup: true };
  return { expenses: [], recoveredFromBackup: false };
}
`,
  },
  {
    path: "tests/ledger.test.ts",
    language: "typescript",
    content: `import { describe, expect, it } from "vitest";
import { computeMinTransfers, computeNetBalances, splitEquallyCents } from "../src/ledger";

describe("SplitFair financial invariants", () => {
  it("conserves every cent when splitting 100.00 across 3 members", () => {
    const shares = splitEquallyCents(10000, ["alice", "bob", "carol"]);
    expect(Object.values(shares).reduce((a, b) => a + b, 0)).toBe(10000);
    expect(shares).toEqual({ alice: 3334, bob: 3333, carol: 3333 });
  });

  it("maintains strict zero-sum net balances across multi-payer group dinner", () => {
    const net = computeNetBalances([
      { id: "e1", title: "Hotpot", paidBy: "alice", amountCents: 10000, participants: ["alice", "bob", "carol"], createdAt: "2026-12-01" },
      { id: "e2", title: "Drinks", paidBy: "bob", amountCents: 3000, participants: ["alice", "bob", "carol"], createdAt: "2026-12-01" },
    ]);
    expect(Object.values(net).reduce((a, b) => a + b, 0)).toBe(0);
    const transfers = computeMinTransfers([
      { id: "e1", title: "Hotpot", paidBy: "alice", amountCents: 10000, participants: ["alice", "bob", "carol"], createdAt: "2026-12-01" },
      { id: "e2", title: "Drinks", paidBy: "bob", amountCents: 3000, participants: ["alice", "bob", "carol"], createdAt: "2026-12-01" },
    ]);
    expect(transfers.length).toBe(2);
    expect(transfers.reduce((s, t) => s + t.amountCents, 0)).toBe(5666);
  });

  it("rejects non-positive amounts and empty participant lists", () => {
    expect(() => splitEquallyCents(0, ["alice"])).toThrow();
    expect(() => splitEquallyCents(500, [])).toThrow();
  });
});
`,
  },
];

const NO_DEMO_FILES: DemoFileSpec[] = [
  {
    path: "README.md",
    language: "markdown",
    content: `# AA Script\n\nRun \`python3 app.py\`.\n`,
  },
  {
    path: "app.py",
    language: "python",
    content: `expenses = []

def add_expense(payer, amount, people):
    # Bug: uses float rounding directly; 100 / 3 -> 33.33 * 3 = 99.99 (loses 0.01)
    # Bug: crashes with ZeroDivisionError if people is empty; no persistence or edit/delete
    each = round(amount / len(people), 2)
    expenses.append({"payer": payer, "amount": amount, "each": each, "people": people})

if __name__ == "__main__":
    add_expense("Alice", 100.0, ["Alice", "Bob", "Carol"])
    print(expenses)
`,
  },
];

function buildZipPayload(files: DemoFileSpec[]): { buffer: Buffer; manifest: SubmissionFileEntry[] } {
  const input: Record<string, Uint8Array> = {};
  const manifest: SubmissionFileEntry[] = [];
  for (const f of files) {
    const bytes = strToU8(f.content);
    input[f.path] = bytes;
    manifest.push({
      path: f.path,
      size: bytes.byteLength,
      isText: true,
      language: f.language,
    });
  }
  const zipped = zipSync(input, { level: 6 });
  return { buffer: Buffer.from(zipped), manifest };
}

export async function seedDemoSessions(): Promise<{ created: string[]; existing: string[] }> {
  ensureSeeded();

  const problem =
    queryOne<ProblemRecord>(`SELECT * FROM problems WHERE slug = 'group-expense-splitter' LIMIT 1`) ||
    queryOne<ProblemRecord>(`SELECT * FROM problems ORDER BY created_at ASC LIMIT 1`);

  if (!problem) {
    throw new Error("No seeded problem found in database");
  }

  const snapshot: ProblemSnapshot = {
    id: problem.id,
    slug: problem.slug,
    title: problem.title,
    summary: problem.summary,
    description_md: problem.description_md,
    hidden_rubric: problem.hidden_rubric,
    checklist: JSON.parse(problem.checklist_json),
    duration_minutes: problem.duration_minutes,
  };

  const created: string[] = [];
  const existing: string[] = [];
  const now = new Date();
  const iso = (offsetMin: number) => new Date(now.getTime() + offsetMin * 60_000).toISOString();

  // 1) Senior Engineer Strong Pass Demo
  if (queryOne<{ id: string }>(`SELECT id FROM interview_sessions WHERE id = ?`, DEMO_SESSION_IDS.SENIOR_PASS)) {
    existing.push(DEMO_SESSION_IDS.SENIOR_PASS);
  } else {
    const sid = DEMO_SESSION_IDS.SENIOR_PASS;
    const { buffer, manifest } = buildZipPayload(PASS_DEMO_FILES);
    const archiveKey = `submissions/${sid}/splitfair-demo.zip`;
    await storage.putBuffer(archiveKey, buffer);

    const scores = {
      thinking_logic: 86,
      architecture_design: 84,
      ai_verification: 80,
    };
    const verdict = evaluateRubricVerdict({
      targetLevel: "senior",
      scores,
      confidence: "HIGH",
      deliveryOffTopicOrEmpty: false,
      integrityRiskFlagged: false,
      modelRecommendation: "STRONG_YES",
    });

    const integrity: DataIntegrityReport = {
      confidence: "HIGH",
      impactedJudgment: false,
      impactStatement: "演示样例：完整覆盖源码交付、测试验证与过程锚点（内置只读演示数据，零 API Key 可预览）。",
      elapsedDurationMs: 42 * 60_000,
      recordedVideoMs: 42 * 60_000,
      videoCoveragePct: 100,
      readySegmentCount: 0,
      failedSegmentCount: 0,
      snapshotCount: 0,
      hasCodeSubmission: true,
      codeFileCount: manifest.length,
      hasMicrophone: true,
      missingSignals: [],
      availableSignals: ["演示源码包（含单元测试与 README）", "40/40/20 结构化面评样例"],
    };

    runSql(
      `INSERT INTO interview_sessions
       (id, problem_id, problem_snapshot_json, candidate_name, candidate_role, candidate_email, target_level,
        invite_token_hash, invite_expires_at, invite_redeemed_at, status, duration_minutes,
        started_at, deadline_at, submitted_at, completed_at, consent_accepted_at, has_microphone,
        retention_expires_at, human_decision, human_notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'senior', ?, ?, ?, 'COMPLETED', 60, ?, ?, ?, ?, ?, 1, ?, 'PENDING', '', ?, ?)`,
      sid,
      problem.id,
      JSON.stringify(snapshot),
      "林知行（演示样例）",
      "Senior Full-Stack Engineer",
      "demo.pass@example.com",
      sha256Hex(`demo-token-${sid}`),
      iso(72 * 60),
      iso(-120),
      iso(-120),
      iso(-60),
      iso(-78),
      iso(-77),
      iso(-120),
      iso(60 * 24 * 60),
      iso(-130),
      iso(-77)
    );

    runSql(
      `INSERT INTO submissions
       (id, session_id, filename, archive_key, size_bytes, file_count, file_manifest_json, candidate_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `sub_${sid}`,
      sid,
      "splitfair-demo.zip",
      archiveKey,
      buffer.byteLength,
      manifest.length,
      JSON.stringify(manifest),
      "主动砍掉登录与小票识别，聚焦多成员垫付录入与最少转账结算；全程整数分计算，修正了 AI 初版 100/3 四舍五入丢 1 分钱的问题，并补充了守恒单测与原子落盘。",
      iso(-78)
    );

    runSql(
      `INSERT INTO evaluation_reports
       (id, session_id, status, mode, recommendation, summary, scores_json, checklist_json,
        timeline_json, red_flags_json, transcript_json, code_review_json, data_integrity_json,
        model_info, error_message, created_at, updated_at)
       VALUES (?, ?, 'READY', 'AI_FULL', ?, ?, ?, '[]', ?, '[]', '[]', ?, ?, ?, NULL, ?, ?)`,
      `rep_${sid}`,
      sid,
      verdict.finalRecommendation,
      "候选人展现了清晰的产品减法思维与扎实的高级工程师端到端交付素养。面对开放的多人 AA 记账题目，主动砍掉登录、汇率与 OCR 等外围噪音，聚焦“多人垫付录入 → 最小转账结算”核心闭环；财务逻辑严密，全程采用整数分（cents）消除浮点误差并确定性分配除不尽尾差（保证净余额严格零和守恒）；核心纯计算引擎与原子持久化存储解耦干净，且通过针对性反例单测验证了关键不变量。",
      JSON.stringify(scores),
      JSON.stringify([
        {
          offset_ms: 180_000,
          label: "收敛产品 MVP 与金额口径",
          category: "milestone",
          detail: "先明确砍掉外围功能，定清整数分与除不尽尾差分配策略再进入编码。",
        },
        {
          offset_ms: 1_320_000,
          label: "纠偏 AI 生成的浮点四舍五入缺陷",
          category: "ai_collab",
          detail: "识别出 AI 初版 round(amount/n, 2) 会丢 0.01，改为确定性整数余数分配并补零和单测。",
        },
        {
          offset_ms: 2_280_000,
          label: "本地单测与异常恢复演示",
          category: "demo",
          detail: "运行 3 条守恒与异常边界单测全绿，演示 tmp+rename 落盘与损坏备份恢复。",
        },
      ]),
      JSON.stringify({
        verdict_headline: "产品减法清醒、财务与架构逻辑严密的高级通才候选人，建议强烈推荐进入二面",
        dimension_notes: {
          thinking_logic:
            "产品范围取舍果断，直击“谁付钱、谁参与、最少转几次账”核心痛点；金额运算严谨采用整数分并确定性处理 100/3 除不尽尾差，所有净额满足零和守恒，异常输入校验完备且与 README 口径自洽。",
          architecture_design:
            "纯计算结算引擎（ledger.ts）与原子持久化/损坏回退（storage.ts）职责边界清晰、零冗余框架堆砌；在 60 分钟内兼顾了最小转账算法、原子写盘防损与清晰可扩展的数据模型。",
          ai_verification:
            "能主导产品与架构约束而非顺从 AI 首版输出，精准纠偏模型常见的浮点四舍五入丢分缺陷，并编写了高信号守恒回归单测，交付物极度干净可控。",
        },
        highlights: [
          "产品减法与边界意识出色：60 分钟果断舍弃外围噪音，聚焦高价值 AA 最小结算闭环。",
          "财务级逻辑严谨性：统一整数分计算并确定性分摊除不尽尾差，严格守住总账零和守恒。",
          "具备清晰的 AI 认知所有权：主动纠偏 AI 浮点误差并用反例单测锁定，持久化采用 tmp+rename+bak 防损。",
        ],
        concerns: [
          "当前仅实现了均分（Equal Split），若二面扩展为“按权重/指定金额混合分摊 + 历史账单部分退款”，可进一步考察其数据结构扩展能力。",
        ],
        referenced_files: ["src/ledger.ts", "src/storage.ts", "tests/ledger.test.ts", "README.md"],
        next_round_focus: [
          "若在现有模型上增加“某人多点了一杯酒的固定附加额 + 其余按权重分摊”，核心数据结构与尾差分配应如何平滑演进？",
          "多人同时在线编辑同一旅行账本时，如何避免并发改账导致的结算状态错乱？",
        ],
        rubric_verdict: verdict,
        deliverables: {
          hasSubmission: true,
          filename: "splitfair-demo.zip",
          sizeBytes: buffer.byteLength,
          totalFiles: manifest.length,
          sourceFilesCount: 3,
          hasReadme: true,
          hasTests: true,
          languageBreakdown: [
            { language: "typescript", count: 3 },
            { language: "markdown", count: 1 },
          ],
          candidateNotes:
            "主动砍掉登录与小票识别，聚焦多成员垫付录入与最少转账结算；全程整数分计算，修正了 AI 初版 100/3 四舍五入丢 1 分钱的问题，并补充了守恒单测与原子落盘。",
          uploadedAt: iso(-78),
        },
      }),
      JSON.stringify(integrity),
      "demo-fixture (内置演示样例)",
      iso(-77),
      iso(-77)
    );

    runSql(
      `INSERT INTO audit_logs (id, actor_type, actor_id, action, target_type, target_id, meta_json, created_at)
       VALUES (?, 'SYSTEM', 'demo-seeder', 'DEMO_SESSION_SEEDED', 'SESSION', ?, '{}', ?)`,
      `aud_${sid}`,
      sid,
      iso(-77)
    );
    created.push(sid);
  }

  // 2) Red-line Rejection Demo (Fundamental Capability Fail)
  if (queryOne<{ id: string }>(`SELECT id FROM interview_sessions WHERE id = ?`, DEMO_SESSION_IDS.REDLINE_NO)) {
    existing.push(DEMO_SESSION_IDS.REDLINE_NO);
  } else {
    const sid = DEMO_SESSION_IDS.REDLINE_NO;
    const { buffer, manifest } = buildZipPayload(NO_DEMO_FILES);
    const archiveKey = `submissions/${sid}/rough-aa-demo.zip`;
    await storage.putBuffer(archiveKey, buffer);

    const scores = {
      thinking_logic: 35,
      architecture_design: 30,
      ai_verification: 30,
    };
    const verdict = evaluateRubricVerdict({
      targetLevel: "senior",
      scores,
      confidence: "MEDIUM",
      deliveryOffTopicOrEmpty: false,
      integrityRiskFlagged: false,
      modelRecommendation: "NO",
    });

    const integrity: DataIntegrityReport = {
      confidence: "MEDIUM",
      impactedJudgment: false,
      impactStatement: "演示样例：展示 D1/D2 触发 R2 根本能力红线时的程序化否决与结构化差距分析。",
      elapsedDurationMs: 28 * 60_000,
      recordedVideoMs: 28 * 60_000,
      videoCoveragePct: 100,
      readySegmentCount: 0,
      failedSegmentCount: 0,
      snapshotCount: 0,
      hasCodeSubmission: true,
      codeFileCount: manifest.length,
      hasMicrophone: false,
      missingSignals: [],
      availableSignals: ["演示源码包", "40/40/20 红线裁决样例"],
    };

    runSql(
      `INSERT INTO interview_sessions
       (id, problem_id, problem_snapshot_json, candidate_name, candidate_role, candidate_email, target_level,
        invite_token_hash, invite_expires_at, invite_redeemed_at, status, duration_minutes,
        started_at, deadline_at, submitted_at, completed_at, consent_accepted_at, has_microphone,
        retention_expires_at, human_decision, human_notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'senior', ?, ?, ?, 'COMPLETED', 60, ?, ?, ?, ?, ?, 0, ?, 'PENDING', '', ?, ?)`,
      sid,
      problem.id,
      JSON.stringify(snapshot),
      "陈样例（红线淘汰演示）",
      "Backend Engineer",
      "demo.reject@example.com",
      sha256Hex(`demo-token-${sid}`),
      iso(72 * 60),
      iso(-180),
      iso(-180),
      iso(-120),
      iso(-152),
      iso(-151),
      iso(-180),
      iso(60 * 24 * 60),
      iso(-190),
      iso(-151)
    );

    runSql(
      `INSERT INTO submissions
       (id, session_id, filename, archive_key, size_bytes, file_count, file_manifest_json, candidate_notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      `sub_${sid}`,
      sid,
      "rough-aa-demo.zip",
      archiveKey,
      buffer.byteLength,
      manifest.length,
      JSON.stringify(manifest),
      "时间较紧，只写了一个简单的均分打印脚本。",
      iso(-152)
    );

    runSql(
      `INSERT INTO evaluation_reports
       (id, session_id, status, mode, recommendation, summary, scores_json, checklist_json,
        timeline_json, red_flags_json, transcript_json, code_review_json, data_integrity_json,
        model_info, error_message, created_at, updated_at)
       VALUES (?, ?, 'READY', 'AI_FULL', ?, ?, ?, '[]', '[]', '[]', '[]', ?, ?, ?, NULL, ?, ?)`,
      `rep_${sid}`,
      sid,
      verdict.finalRecommendation,
      "候选人仅提交了 11 行内存脚本，直接使用浮点四舍五入分摊导致 100/3 丢 0.01 且缺少任何结算汇总、修改/删除账单、持久化存储与输入校验（空参与人直接除零崩溃）。D1 与 D2 均显著低于高级工程师基线并触发 R2 根本能力红线，不建议推进二面。",
      JSON.stringify(scores),
      JSON.stringify({
        verdict_headline: "存在基础金额精度与除零缺陷且缺少结算与持久化闭环，触发 R2 红线不建议通过",
        dimension_notes: {
          thinking_logic:
            "直接使用 round(amount / len(people), 2) 导致 100 元 3 人均分总和变为 99.99 丢失 1 分钱；未校验空参与人、负数金额，也未计算最终谁转给谁的结算方案。",
          architecture_design:
            "所有数据存放在全局内存列表，无任何领域分层、本地持久化、修改/撤销能力或可用交互闭环，仅停留在极简脚本片段。",
          ai_verification:
            "未编写任何单元测试或边界验证，连脚本内自带的 100/3 样例都会产生账目不平却未察觉，缺乏基本验收闭环。",
        },
        highlights: [],
        concerns: [
          "财务逻辑存在明显缺陷：浮点直接四舍五入造成总账不守恒（100/3 丢失 0.01），且未防御空参与人除零崩溃。",
          "工程与产品闭环缺失：无最小转账结算、无改删账单、无本地持久化，无法构成可用工具原型。",
          "缺乏基本自测意识：没有任何验证测试，对核心边界问题毫无察觉。",
        ],
        referenced_files: ["app.py", "README.md"],
        next_round_focus: [],
        rubric_verdict: verdict,
        deliverables: {
          hasSubmission: true,
          filename: "rough-aa-demo.zip",
          sizeBytes: buffer.byteLength,
          totalFiles: manifest.length,
          sourceFilesCount: 1,
          hasReadme: true,
          hasTests: false,
          languageBreakdown: [
            { language: "python", count: 1 },
            { language: "markdown", count: 1 },
          ],
          candidateNotes: "时间较紧，只写了一个简单的均分打印脚本。",
          uploadedAt: iso(-152),
        },
      }),
      JSON.stringify(integrity),
      "demo-fixture (内置演示样例)",
      iso(-151),
      iso(-151)
    );

    runSql(
      `INSERT INTO audit_logs (id, actor_type, actor_id, action, target_type, target_id, meta_json, created_at)
       VALUES (?, 'SYSTEM', 'demo-seeder', 'DEMO_SESSION_SEEDED', 'SESSION', ?, '{}', ?)`,
      `aud_${sid}`,
      sid,
      iso(-151)
    );
    created.push(sid);
  }

  return { created, existing };
}
