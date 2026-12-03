"use client";

import { useState } from "react";
import { Lock, ShieldCheck, Video } from "lucide-react";

export function AdminAuthGate({
  initialized,
  onAuthenticated,
}: {
  initialized: boolean;
  onAuthenticated: () => void;
}) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("招聘管理员");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const endpoint = initialized ? "/api/admin/auth/login" : "/api/admin/auth/setup";
      const payload = initialized ? { email, password } : { email, name, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "操作失败");
        return;
      }
      onAuthenticated();
    } catch {
      setError("网络请求失败，请重试");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Video className="h-4 w-4" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900">AI Interview 控制台</div>
            <div className="text-xs text-slate-500">
              {initialized ? "面试官 / HR 安全登录" : "首次启动：初始化管理员账号"}
            </div>
          </div>
        </div>

        {!initialized && (
          <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-indigo-100 bg-indigo-50/70 p-3.5 text-xs leading-relaxed text-indigo-900">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <span>
              为保证开源部署安全，本系统不预设默认弱口令。请创建首个管理员账号，系统已为你自动预置 2 道语言无关示范题。
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {!initialized && (
            <div>
              <label className="block text-xs font-medium text-slate-700">管理员名称</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700">管理员邮箱</label>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="admin@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700">
              密码{!initialized ? "（至少 8 位）" : ""}
            </label>
            <input
              type="password"
              required
              minLength={initialized ? 1 : 8}
              autoComplete={initialized ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {submitting
              ? "请稍候..."
              : initialized
                ? "登录管理控制台"
                : "完成初始化并进入控制台"}
          </button>
        </form>
      </div>
    </div>
  );
}
