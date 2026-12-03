export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function formatOffsetMs(ms: number): string {
  return formatDurationSeconds(Math.floor(Math.max(0, ms) / 1000));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export const SESSION_STATUS_META: Record<
  string,
  { label: string; badgeClass: string }
> = {
  CREATED: { label: "待开始", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
  PRECHECK: { label: "准备中", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  CODING: { label: "面试中", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  SUBMITTED: { label: "已交卷", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  PROCESSING: { label: "处理中", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  COMPLETED: { label: "待复核", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  PARTIAL_READY: { label: "可复核(部分降级)", badgeClass: "bg-yellow-50 text-yellow-800 border-yellow-200" },
  EXPIRED: { label: "已过期", badgeClass: "bg-zinc-100 text-zinc-500 border-zinc-200" },
  ABORTED: { label: "已作废", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
};

export const DECISION_META: Record<string, { label: string; badgeClass: string }> = {
  PENDING: { label: "未拍板", badgeClass: "bg-slate-100 text-slate-600 border-slate-200" },
  PASS: { label: "通过 · 进二面", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  HOLD: { label: "待定", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  REJECT: { label: "不通过", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
};

export const RECOMMENDATION_META: Record<string, { label: string; badgeClass: string }> = {
  STRONG_YES: { label: "AI 强烈推荐", badgeClass: "bg-emerald-100 text-emerald-800" },
  YES: { label: "AI 建议进二面", badgeClass: "bg-emerald-50 text-emerald-700" },
  NEEDS_REVIEW: { label: "AI 建议重点复核", badgeClass: "bg-amber-50 text-amber-800" },
  NO: { label: "AI 不建议", badgeClass: "bg-rose-50 text-rose-700" },
  MANUAL_ONLY: { label: "人工复核模式", badgeClass: "bg-slate-100 text-slate-700" },
};
