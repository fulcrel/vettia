"use client";

import { useState } from "react";
import { Cpu, Database, HardDrive, Shield, Trash2 } from "lucide-react";
import { formatBytes, formatDateTime } from "@/lib/client/format";

export interface OverviewData {
  stats: {
    media: {
      segmentCount: number;
      recordingBytes: number;
      submissionCount: number;
      submissionBytes: number;
      activeSessionsWithMedia: number;
    };
    problems: { total: number; active: number };
  };
  system: {
    aiConfigured: boolean;
    evalModel: string;
    defaultRetentionDays: number;
    storageMode: string;
    databaseMode: string;
  };
  recentAudits: Array<{
    id: string;
    actor_type: string;
    actor_id: string;
    action: string;
    target_type: string;
    target_id: string;
    meta_json: string;
    created_at: string;
  }>;
}

export function MediaAndAuditPanel({
  overview,
  onRefresh,
}: {
  overview: OverviewData;
  onRefresh: () => Promise<void>;
}) {
  const [cleaning, setCleaning] = useState(false);
  const [cleanupMsg, setCleanupMsg] = useState<string | null>(null);

  const handleCleanup = async () => {
    setCleaning(true);
    setCleanupMsg(null);
    try {
      const res = await fetch("/api/admin/media/cleanup", { method: "POST" });
      const data = (await res.json()) as { sessionsCleaned?: number; deletedFiles?: number };
      setCleanupMsg(
        `已完成过期扫描：清理 ${data.sessionsCleaned ?? 0} 个超期场次，释放 ${data.deletedFiles ?? 0} 个文件。`
      );
      await onRefresh();
    } finally {
      setCleaning(false);
    }
  };

  const totalBytes = overview.stats.media.recordingBytes + overview.stats.media.submissionBytes;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <HardDrive className="h-4 w-4 text-indigo-600" />
            录屏与代码存储占用
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{formatBytes(totalBytes)}</div>
          <div className="mt-1 text-xs text-slate-500">
            录屏 {overview.stats.media.segmentCount} 段（{formatBytes(overview.stats.media.recordingBytes)}）· 代码包{" "}
            {overview.stats.media.submissionCount} 份
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Database className="h-4 w-4 text-emerald-600" />
            运行引擎与保留策略
          </div>
          <div className="mt-2 text-base font-bold text-slate-900">
            {overview.system.databaseMode} / {overview.system.storageMode}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            默认隐私保留周期：{overview.system.defaultRetentionDays} 天
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <Cpu className="h-4 w-4 text-amber-600" />
            AI 自动评估网关
          </div>
          <div className="mt-2 text-base font-bold text-slate-900">
            {overview.system.aiConfigured ? `已启用 (${overview.system.evalModel})` : "本地启发式模式"}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {overview.system.aiConfigured
              ? "交卷后自动执行代码审查与时间轴摘要"
              : "在 .env 配置 OPENAI_API_KEY 即可启用自动 AI 评审"}
          </div>
        </div>
      </div>

      {/* Retention cleanup bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div>
          <h3 className="text-sm font-bold text-slate-900">录屏隐私生命周期清理</h3>
          <p className="mt-1 text-xs text-slate-500">
            扫描所有超过保留期（retention_expires_at）的历史场次并彻底删除录像与代码包；也可进入任意场次详情页手动即时销毁。
          </p>
          {cleanupMsg && <p className="mt-2 text-xs font-medium text-emerald-700">{cleanupMsg}</p>}
        </div>
        <button
          type="button"
          disabled={cleaning}
          onClick={handleCleanup}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {cleaning ? "清理中..." : "立即清理过期媒体"}
        </button>
      </div>

      {/* Security audit logs */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center gap-2">
          <Shield className="h-4 w-4 text-slate-700" />
          <h3 className="text-sm font-bold text-slate-900">安全审计日志（最近 30 条）</h3>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="pb-2 font-medium">时间</th>
                <th className="pb-2 font-medium">操作主体</th>
                <th className="pb-2 font-medium">事件动作</th>
                <th className="pb-2 font-medium">目标对象</th>
                <th className="pb-2 font-medium">详情</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {overview.recentAudits.map((log) => (
                <tr key={log.id} className="text-slate-700">
                  <td className="py-2.5 whitespace-nowrap text-slate-500">
                    {formatDateTime(log.created_at)}
                  </td>
                  <td className="py-2.5 font-mono text-[11px]">
                    {log.actor_type}:{log.actor_id.slice(0, 14)}
                  </td>
                  <td className="py-2.5 font-semibold text-slate-900">{log.action}</td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-600">
                    {log.target_type}/{log.target_id.slice(0, 14)}
                  </td>
                  <td className="max-w-xs truncate py-2.5 font-mono text-[11px] text-slate-500">
                    {log.meta_json}
                  </td>
                </tr>
              ))}
              {overview.recentAudits.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    暂无审计记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
