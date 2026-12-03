import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, FolderArchive, ShieldCheck, Video } from "lucide-react";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <header className="border-b border-slate-200/80 bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Video className="h-4 w-4" />
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-900">
              AI Interview
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              Open Source
            </span>
          </div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            进入管理控制台
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <section className="mx-auto max-w-5xl px-6 py-20">
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            AI 时代自动化技术一面
          </div>
          <h1 className="mt-5 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            不再考八股文，直接考察候选人与 AI 解决真实工程问题的能力
          </h1>
          <p className="mt-5 text-lg leading-relaxed text-slate-600">
            为每次一面签发一次性有效期安全链接。候选人在本机用最顺手的 IDE 与任意 AI 工具完成实战并录屏演示；系统按 40/40/20 三维正交标准自动产出正式《技术一面面试评价报告》，面试官 3 分钟即可核对源码证据并拍板。
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800"
            >
              打开面试官控制台
              <ArrowRight className="h-4 w-4" />
            </Link>
            <span className="text-sm text-slate-500">
              候选人请直接打开招聘方发送的专属一次性面试链接
            </span>
          </div>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: ShieldCheck,
              title: "安全一次性链接",
              desc: "256-bit 高熵令牌仅存哈希、严格有效期；开考即作废防转发，同浏览器刷新可无缝恢复。",
            },
            {
              icon: Clock,
              title: "零焦虑录屏体验",
              desc: "低帧率清晰全屏录制、IndexedDB 本地断网续传、误关共享一键续录、服务端权威倒计时。",
            },
            {
              icon: FolderArchive,
              title: "不限栈本地交付",
              desc: "面向所有技术岗位，拖拽本地项目文件夹自动过滤 node_modules/.git 智能打包上传。",
            },
            {
              icon: CheckCircle2,
              title: "40/40/20 正式面评工作台",
              desc: "对人能力评估（思维/架构/AI协同 + HL/LL）与交付代码/录屏佐证解耦，支持多模型网关与一键复制面评。",
            },
          ].map((card) => (
            <div
              key={card.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <card.icon className="h-5 w-5 text-indigo-600" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">{card.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{card.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
