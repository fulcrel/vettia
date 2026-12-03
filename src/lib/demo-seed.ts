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
    content: `# Team Schedule CLI (Demo Submission)

Zero-dependency TypeScript schedule manager with conflict resolution and undo/redo history.

## Quick Run
\`\`\`bash
npx tsx src/scheduler.ts
npx vitest run
\`\`\`

## Key Assumptions & Design Decisions
1. **Half-open intervals \`[start, end)\`**: Back-to-back meetings (e.g. \`10:00-11:00\` and \`11:00-12:00\`) do **not** conflict.
2. **Cross-midnight support**: All timestamps are normalized to UTC epoch minutes so cross-day windows compare cleanly.
3. **Undo / Redo semantics**: Applying any new mutation after an \`undo()\` explicitly truncates the redo stack to preserve linear history.
4. **Crash-safe local storage**: Writes go to \`schedule.json.tmp\` then atomically rename; corrupted JSON falls back to \`.bak\` with an explicit warning instead of silently wiping data.

## Known Limitations
- Single-process file lock only; multi-node concurrency would require SQLite or a lock server.
`,
  },
  {
    path: "src/scheduler.ts",
    language: "typescript",
    content: `export interface Meeting {
  id: string;
  title: string;
  participants: string[];
  startMin: number; // UTC epoch minutes
  endMin: number;   // strictly > startMin, half-open [startMin, endMin)
}

export interface ConflictReport {
  hasConflict: boolean;
  overlapping: Meeting[];
  suggestedSlots: Array<{ startMin: number; endMin: number }>;
}

export class TeamScheduler {
  private meetings: Map<string, Meeting> = new Map();
  private undoStack: Array<Map<string, Meeting>> = [];
  private redoStack: Array<Map<string, Meeting>> = [];

  constructor(initial: Meeting[] = []) {
    for (const m of initial) {
      this.validateMeeting(m);
      this.meetings.set(m.id, { ...m, participants: [...m.participants] });
    }
  }

  private validateMeeting(m: Meeting): void {
    if (!m.title.trim()) throw new Error("Meeting title is required");
    if (!Number.isFinite(m.startMin) || !Number.isFinite(m.endMin) || m.endMin <= m.startMin) {
      throw new Error("Invalid time range: endMin must be strictly greater than startMin");
    }
  }

  private cloneState(): Map<string, Meeting> {
    const copy = new Map<string, Meeting>();
    for (const [k, v] of this.meetings.entries()) {
      copy.set(k, { ...v, participants: [...v.participants] });
    }
    return copy;
  }

  private snapshotForUndo(): void {
    this.undoStack.push(this.cloneState());
    // Clear redo stack on any new mutation after undo
    this.redoStack = [];
  }

  /** Half-open [a.start, a.end) overlaps [b.start, b.end) iff a.start < b.end && b.start < a.end */
  checkConflict(candidate: Meeting, ignoreId?: string): ConflictReport {
    this.validateMeeting(candidate);
    const participantSet = new Set(candidate.participants);
    const overlapping = [...this.meetings.values()]
      .filter((m) => m.id !== ignoreId)
      .filter((m) => m.participants.some((p) => participantSet.has(p)))
      .filter((m) => candidate.startMin < m.endMin && m.startMin < candidate.endMin)
      .sort((a, b) => a.startMin - b.startMin);

    if (overlapping.length === 0) {
      return { hasConflict: false, overlapping: [], suggestedSlots: [] };
    }

    const duration = candidate.endMin - candidate.startMin;
    const latestEnd = Math.max(...overlapping.map((m) => m.endMin));
    const suggestedSlots = [
      { startMin: latestEnd, endMin: latestEnd + duration },
      { startMin: latestEnd + 30, endMin: latestEnd + 30 + duration },
    ];
    return { hasConflict: true, overlapping, suggestedSlots };
  }

  addMeeting(meeting: Meeting): ConflictReport {
    const report = this.checkConflict(meeting);
    if (report.hasConflict) return report;
    this.snapshotForUndo();
    this.meetings.set(meeting.id, { ...meeting, participants: [...meeting.participants] });
    return report;
  }

  removeMeeting(id: string): boolean {
    if (!this.meetings.has(id)) return false;
    this.snapshotForUndo();
    return this.meetings.delete(id);
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(this.cloneState());
    this.meetings = prev;
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.cloneState());
    this.meetings = next;
    return true;
  }

  list(): Meeting[] {
    return [...this.meetings.values()].sort((a, b) => a.startMin - b.startMin);
  }
}
`,
  },
  {
    path: "src/storage.ts",
    language: "typescript",
    content: `import fs from "node:fs";
import path from "node:path";
import type { Meeting } from "./scheduler";

export function saveMeetingsAtomic(filePath: string, meetings: Meeting[]): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = \`\${filePath}.tmp\`;
  const bakPath = \`\${filePath}.bak\`;

  if (fs.existsSync(filePath)) {
    fs.copyFileSync(filePath, bakPath);
  }
  fs.writeFileSync(tmpPath, JSON.stringify({ version: 1, meetings }, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

export function loadMeetingsResilient(filePath: string): { meetings: Meeting[]; recoveredFromBackup: boolean } {
  const tryRead = (p: string): Meeting[] | null => {
    if (!fs.existsSync(p)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as { meetings?: Meeting[] };
      return Array.isArray(parsed.meetings) ? parsed.meetings : null;
    } catch {
      return null;
    }
  };

  const primary = tryRead(filePath);
  if (primary) return { meetings: primary, recoveredFromBackup: false };

  const backup = tryRead(\`\${filePath}.bak\`);
  if (backup) return { meetings: backup, recoveredFromBackup: true };

  return { meetings: [], recoveredFromBackup: false };
}
`,
  },
  {
    path: "tests/scheduler.test.ts",
    language: "typescript",
    content: `import { describe, expect, it } from "vitest";
import { TeamScheduler } from "../src/scheduler";

describe("TeamScheduler edge cases", () => {
  it("allows back-to-back meetings [10:00,11:00) and [11:00,12:00) without false conflict", () => {
    const s = new TeamScheduler();
    expect(s.addMeeting({ id: "m1", title: "Standup", participants: ["alice"], startMin: 600, endMin: 660 }).hasConflict).toBe(false);
    expect(s.addMeeting({ id: "m2", title: "Design", participants: ["alice"], startMin: 660, endMin: 720 }).hasConflict).toBe(false);
  });

  it("clears redo stack when a new mutation happens after undo", () => {
    const s = new TeamScheduler();
    s.addMeeting({ id: "m1", title: "A", participants: ["alice"], startMin: 600, endMin: 660 });
    s.addMeeting({ id: "m2", title: "B", participants: ["alice"], startMin: 660, endMin: 720 });
    expect(s.undo()).toBe(true);
    s.addMeeting({ id: "m3", title: "C", participants: ["alice"], startMin: 720, endMin: 780 });
    expect(s.redo()).toBe(false);
    expect(s.list().map((m) => m.id)).toEqual(["m1", "m3"]);
  });

  it("returns actionable suggested slots on participant overlap", () => {
    const s = new TeamScheduler();
    s.addMeeting({ id: "m1", title: "Sync", participants: ["bob"], startMin: 600, endMin: 660 });
    const res = s.addMeeting({ id: "m2", title: "1:1", participants: ["bob"], startMin: 630, endMin: 690 });
    expect(res.hasConflict).toBe(true);
    expect(res.suggestedSlots[0]).toEqual({ startMin: 660, endMin: 720 });
  });
});
`,
  },
];

const NO_DEMO_FILES: DemoFileSpec[] = [
  {
    path: "README.md",
    language: "markdown",
    content: `# Schedule Script\n\nRun \`python3 app.py\`.\n`,
  },
  {
    path: "app.py",
    language: "python",
    content: `meetings = []

def add_meeting(title, start, end):
    # Bug: uses <= which flags back-to-back meetings (10-11 & 11-12) as conflicts
    for m in meetings:
        if start <= m["end"] and m["start"] <= end:
            print("Conflict!")
            return
    meetings.append({"title": title, "start": start, "end": end})
    print("Added:", title)

if __name__ == "__main__":
    add_meeting("Standup", 10, 11)
    add_meeting("Review", 11, 12)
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
    queryOne<ProblemRecord>(`SELECT * FROM problems WHERE slug = 'smart-schedule-tool' LIMIT 1`) ||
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
    const archiveKey = `submissions/${sid}/schedule-cli-demo.zip`;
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
      "schedule-cli-demo.zip",
      archiveKey,
      buffer.byteLength,
      manifest.length,
      JSON.stringify(manifest),
      "采用半开区间 [start, end) 避免首尾相接误报；修正了 AI 初版把撤销后写操作未清空 Redo 栈的缺陷；通过 tmp+rename 原子落盘并补充了 3 个核心边界单测。",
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
      "候选人展现了清晰的第一性原理拆解与扎实的高级工程师端到端交付素养。面对题面刻意留白的时间边界与撤销语义，主动采用半开区间 [start, end) 消除了首尾相接误判，并在 README 中清晰收敛了假设与单机局限；核心领域模型与原子持久化存储职责边界干净，主动识别并修复了 AI 初版实现中的 Redo 栈遗留缺陷，且用反例单测完成验证闭环。",
      JSON.stringify(scores),
      JSON.stringify([
        {
          offset_ms: 180_000,
          label: "收敛核心假设与边界",
          category: "milestone",
          detail: "先确定半开区间 [start, end) 与 Undo/Redo 线性语义再开始编码。",
        },
        {
          offset_ms: 1_320_000,
          label: "纠偏 AI 生成代码",
          category: "ai_collab",
          detail: "识别出 AI 初版未在 undo 后新写操作时清空 redoStack，手动修正并补反例单测。",
        },
        {
          offset_ms: 2_280_000,
          label: "本地单测与异常恢复演示",
          category: "demo",
          detail: "运行 3 条边界单元测试全部通过，验证损坏文件自动回退 .bak 备份。",
        },
      ]),
      JSON.stringify({
        verdict_headline: "边界推理严密、抽象克制的高级通才候选人，建议强烈推荐进入二面",
        dimension_notes: {
          thinking_logic:
            "准确抓住排期冲突的本质不变量，主动选用半开区间 [start, end) 处理首尾相接会议与跨午夜时间戳，Undo 后新写操作清空 Redo 栈逻辑严密，README 假设口径与代码实现完全自洽。",
          architecture_design:
            "核心规则引擎（scheduler.ts）与原子持久化/损坏回退（storage.ts）解耦清晰、零重型框架堆砌；在有限时间内兼顾了输入校验、可操作冲突建议槽位、tmp+rename 防写坏及备份恢复，具备良好的端到端闭环意识。",
          ai_verification:
            "能主导架构约束而非被动接受 AI 输出，精准发现并修正 AI 容易遗漏的 Redo 栈状态机缺陷，并针对首尾相接、冲突建议和撤销栈编写了高信号回归单测，交付物极度干净。",
        },
        highlights: [
          "边界定义严谨：主动收敛半开区间 [start, end) 与跨天分钟表示，避免常见首尾相接误报冲突。",
          "容错与持久化品位出色：采用 tmp 文件 + 原子 rename + .bak 损坏回退，而非简单覆盖写 JSON。",
          "具备清晰的 AI 认知所有权：主动识别并修正模型生成的 Redo 栈状态漏洞，且用针对性反例测试锁定。",
        ],
        concerns: [
          "当前冲突建议槽位仅按最后一个重叠会议结束时间顺延，未检测顺延后的新槽位是否与后续已有会议二次撞车（可作为二面追问点）。",
        ],
        referenced_files: ["src/scheduler.ts", "src/storage.ts", "tests/scheduler.test.ts", "README.md"],
        next_round_focus: [
          "针对冲突建议算法：如果顺延后的时间槽恰好与下一场会议冲突，如何设计多参会人空闲区间合并（Interval Merge）算法？",
          "若该工具演进为多人协作在线服务，如何处理并发抢占写冲突（乐观锁 / 分布式锁 / 事件溯源）？",
        ],
        rubric_verdict: verdict,
        deliverables: {
          hasSubmission: true,
          filename: "schedule-cli-demo.zip",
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
            "采用半开区间 [start, end) 避免首尾相接误报；修正了 AI 初版把撤销后写操作未清空 Redo 栈的缺陷；通过 tmp+rename 原子落盘并补充了 3 个核心边界单测。",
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
    const archiveKey = `submissions/${sid}/rough-script-demo.zip`;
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
      "rough-script-demo.zip",
      archiveKey,
      buffer.byteLength,
      manifest.length,
      JSON.stringify(manifest),
      "时间较紧，只实现了基础添加和冲突打印。",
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
      "候选人仅提交了 14 行内存脚本，核心时间区间冲突逻辑存在明显边界错误（将首尾相接的 10-11 与 11-12 误判为冲突），且完全缺失持久化存储、撤销/恢复能力与任何验证测试。D1 与 D2 均显著低于高级工程师基线并触发 R2 根本能力红线，不建议推进二面。",
      JSON.stringify(scores),
      JSON.stringify({
        verdict_headline: "核心逻辑存在基础边界缺陷且缺少持久化与撤销闭环，触发 R2 红线不建议通过",
        dimension_notes: {
          thinking_logic:
            "冲突判断使用闭区间 <= 导致相邻排期（10-11 与 11-12）直接误报冲突；未区分不同参会人，也未对撤销/重做与数据输入边界作任何假设收敛。",
          architecture_design:
            "所有状态散落在全局内存列表里，无任何领域抽象、持久化落盘、冲突替代建议或异常输入校验，不满足端到端可用工具的基本工程要求。",
          ai_verification:
            "未编写任何自动化测试，连示例脚本自身的相邻排期用例都会在首次运行暴露错误却未被修正，缺乏基本的自证验证闭环。",
        },
        highlights: [],
        concerns: [
          "基础区间逻辑错误：start <= end 误把首尾相接会议判为冲突，说明未对核心规则做边界推演。",
          "工程闭环严重缺失：无本地持久化、无撤销/恢复、无参会人维度建模，仅停留在原型片段。",
          "缺乏基本验收意识：脚本内硬编码的两个示例就会互相冲突，提交前未做有效验证。",
        ],
        referenced_files: ["app.py", "README.md"],
        next_round_focus: [],
        rubric_verdict: verdict,
        deliverables: {
          hasSubmission: true,
          filename: "rough-script-demo.zip",
          sizeBytes: buffer.byteLength,
          totalFiles: manifest.length,
          sourceFilesCount: 1,
          hasReadme: true,
          hasTests: false,
          languageBreakdown: [
            { language: "python", count: 1 },
            { language: "markdown", count: 1 },
          ],
          candidateNotes: "时间较紧，只实现了基础添加和冲突打印。",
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
