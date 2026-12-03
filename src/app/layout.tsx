import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI Interview — AI 时代自动化技术一面平台",
  description:
    "开源、语言无关的自动化技术一面系统：一次性有效期安全链接、浏览器全屏分段录屏、本机自由 AI 编码与一体化复核控制台。",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
