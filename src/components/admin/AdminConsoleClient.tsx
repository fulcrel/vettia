"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  ClipboardList,
  Cpu,
  HardDrive,
  LogOut,
  RefreshCw,
  Video,
} from "lucide-react";
import { AdminAuthGate } from "./AdminAuthGate";
import { LlmSettingsPanel } from "./LlmSettingsPanel";
import { MediaAndAuditPanel, type OverviewData } from "./MediaAndAuditPanel";
import { ProblemsManager, type AdminProblem } from "./ProblemsManager";
import { SessionsManager, type AdminSessionListItem } from "./SessionsManager";

type ConsoleTab = "sessions" | "problems" | "llm" | "media";

export function AdminConsoleClient() {
  const [authState, setAuthState] = useState<{
    loading: boolean;
    initialized: boolean;
    authenticated: boolean;
    admin?: { email: string; name: string };
  }>({ loading: true, initialized: true, authenticated: false });

  const [activeTab, setActiveTab] = useState<ConsoleTab>("sessions");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [problems, setProblems] = useState<AdminProblem[]>([]);
  const [sessions, setSessions] = useState<AdminSessionListItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [decisionFilter, setDecisionFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const checkAuth = useCallback(async () => {
    const res = await fetch("/api/admin/auth/status", { cache: "no-store" });
    const data = (await res.json()) as {
      initialized: boolean;
      authenticated: boolean;
      admin?: { email: string; name: string };
    };
    setAuthState({
      loading: false,
      initialized: data.initialized,
      authenticated: data.authenticated,
      admin: data.admin,
    });
  }, []);

  const fetchSessions = useCallback(
    async (opts?: { status?: string; decision?: string; q?: string }) => {
      const s = opts?.status ?? statusFilter;
      const d = opts?.decision ?? decisionFilter;
      const q = opts?.q ?? searchQuery;
      const qs = new URLSearchParams();
      if (s && s !== "ALL") qs.set("status", s);
      if (d && d !== "ALL") qs.set("decision", d);
      if (q) qs.set("q", q);
      const res = await fetch(`/api/admin/sessions?${qs.toString()}`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { sessions: AdminSessionListItem[] };
        setSessions(data.sessions);
      }
    },
    [statusFilter, decisionFilter, searchQuery]
  );

  const fetchAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const [ovRes, probRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/problems", { cache: "no-store" }),
      ]);
      if (ovRes.ok) {
        setOverview((await ovRes.json()) as OverviewData);
      }
      if (probRes.ok) {
        const pData = (await probRes.json()) as { problems: AdminProblem[] };
        setProblems(pData.problems);
      }
      await fetchSessions();
    } finally {
      setRefreshing(false);
    }
  }, [fetchSessions]);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (authState.authenticated) {
      void fetchAll();
    }
  }, [authState.authenticated, fetchAll]);

  const handleLogout = async () => {
    await fetch("/api/admin/auth/logout", { method: "POST" });
    await checkAuth();
  };

  if (authState.loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <RefreshCw className="h-5 w-5 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!authState.authenticated) {
    return (
      <AdminAuthGate
        initialized={authState.initialized}
        onAuthenticated={() => {
          void checkAuth();
        }}
      />
    );
  }

  const pendingReviewCount = sessions.filter(
    (s) => (s.status === "COMPLETED" || s.status === "PARTIAL_READY") && s.human_decision === "PENDING"
  ).length;
  const activeCodingCount = sessions.filter((s) => s.status === "CODING").length;
  const aiConfigured = Boolean(overview?.system?.aiConfigured);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
                <Video className="h-4 w-4" />
              </div>
              <span className="text-sm font-bold tracking-tight text-slate-900">
                AI Interview 控制台
              </span>
            </div>

            <nav className="flex flex-wrap items-center gap-1">
              {[
                { id: "sessions" as const, label: "面试记录", icon: ClipboardList, badge: pendingReviewCount },
                { id: "problems" as const, label: "题库 & Chat出题", icon: BookOpen, badge: problems.length },
                { id: "llm" as const, label: "AI 模型设置", icon: Cpu, badge: 0 },
                { id: "media" as const, label: "录屏与安全审计", icon: HardDrive, badge: 0 },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <tab.icon className="h-3.5 w-3.5" />
                  {tab.label}
                  {tab.badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] ${
                        activeTab === tab.id ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab("llm")}
              className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 font-medium transition sm:inline-flex ${
                aiConfigured
                  ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "bg-amber-50 text-amber-800 hover:bg-amber-100"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              {aiConfigured ? `AI: ${overview?.system.evalModel}` : "AI 未配置 · 点击设置"}
            </button>
            {activeCodingCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 font-medium text-indigo-700">
                <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
                {activeCodingCount} 人面试中
              </span>
            )}
            <button
              type="button"
              onClick={() => fetchAll()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              刷新
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {activeTab === "sessions" && (
          <SessionsManager
            sessions={sessions}
            problems={problems}
            statusFilter={statusFilter}
            decisionFilter={decisionFilter}
            searchQuery={searchQuery}
            onFilterChange={(next) => {
              const s = next.status ?? statusFilter;
              const d = next.decision ?? decisionFilter;
              const q = next.q ?? searchQuery;
              setStatusFilter(s);
              setDecisionFilter(d);
              setSearchQuery(q);
              void fetchSessions({ status: s, decision: d, q });
            }}
            onCreated={fetchAll}
          />
        )}

        {activeTab === "problems" && (
          <ProblemsManager
            problems={problems}
            aiConfigured={aiConfigured}
            onOpenLlmSettings={() => setActiveTab("llm")}
            onChanged={fetchAll}
          />
        )}

        {activeTab === "llm" && <LlmSettingsPanel onSaved={fetchAll} />}

        {activeTab === "media" && overview && (
          <MediaAndAuditPanel overview={overview} onRefresh={fetchAll} />
        )}
      </main>
    </div>
  );
}
