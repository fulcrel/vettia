"use client";

import { useMemo } from "react";
import { renderSafeMarkdown } from "@/lib/markdown";

export function MarkdownView({ content, className = "" }: { content: string; className?: string }) {
  const html = useMemo(() => renderSafeMarkdown(content), [content]);
  return (
    <div
      className={`markdown-body text-sm ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
