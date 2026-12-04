"use client";

import React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

export interface MarkdownRendererProps {
  content: string;
  className?: string;
}

const markdownComponents: Components = {
  h1: ({ className, children, ...props }) => (
    <h1
      className={cn(
        "mt-6 mb-3 first:mt-0 text-[20px] font-bold leading-snug tracking-tight text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </h1>
  ),
  h2: ({ className, children, ...props }) => (
    <h2
      className={cn(
        "mt-6 mb-3 first:mt-0 border-b border-[var(--border)] pb-1.5 text-[16px] font-semibold leading-snug tracking-tight text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </h2>
  ),
  h3: ({ className, children, ...props }) => (
    <h3
      className={cn(
        "mt-5 mb-2 first:mt-0 text-[14px] font-semibold leading-snug text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </h3>
  ),
  h4: ({ className, children, ...props }) => (
    <h4
      className={cn(
        "mt-4 mb-1.5 first:mt-0 text-[13px] font-semibold leading-snug text-[var(--text-secondary)] uppercase tracking-wide",
        className
      )}
      {...props}
    >
      {children}
    </h4>
  ),
  p: ({ className, children, ...props }) => (
    <p
      className={cn(
        "my-2.5 first:mt-0 last:mb-0 text-[14px] leading-relaxed text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </p>
  ),
  strong: ({ className, children, ...props }) => (
    <strong
      className={cn("font-semibold text-[var(--text-primary)]", className)}
      {...props}
    >
      {children}
    </strong>
  ),
  em: ({ className, children, ...props }) => (
    <em
      className={cn("italic text-[var(--text-secondary)]", className)}
      {...props}
    >
      {children}
    </em>
  ),
  ul: ({ className, children, ...props }) => (
    <ul
      className={cn(
        "my-2.5 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--text-primary)] marker:text-[var(--primary)]",
        className
      )}
      {...props}
    >
      {children}
    </ul>
  ),
  ol: ({ className, children, ...props }) => (
    <ol
      className={cn(
        "my-2.5 list-decimal space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--text-primary)] marker:font-medium marker:text-[var(--text-secondary)]",
        className
      )}
      {...props}
    >
      {children}
    </ol>
  ),
  li: ({ className, children, ...props }) => (
    <li className={cn("pl-0.5 leading-relaxed", className)} {...props}>
      {children}
    </li>
  ),
  pre: ({ className, children, ...props }) => (
    <pre
      className={cn(
        "my-3 overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] p-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] [&_code]:rounded-none [&_code]:border-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-inherit",
        className
      )}
      {...props}
    >
      {children}
    </pre>
  ),
  code: ({ className, children, ...props }) => (
    <code
      className={cn(
        "rounded-[4px] border border-[var(--border)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono text-[0.875em] text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </code>
  ),
  table: ({ className, children, ...props }) => (
    <div className="my-4 w-full overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
      <table
        className={cn("w-full border-collapse text-left text-[13px]", className)}
        {...props}
      >
        {children}
      </table>
    </div>
  ),
  thead: ({ className, children, ...props }) => (
    <thead
      className={cn(
        "border-b border-[var(--border)] bg-[var(--surface-elevated)] text-[12px] font-semibold text-[var(--text-secondary)]",
        className
      )}
      {...props}
    >
      {children}
    </thead>
  ),
  tbody: ({ className, children, ...props }) => (
    <tbody
      className={cn("divide-y divide-[var(--border)]", className)}
      {...props}
    >
      {children}
    </tbody>
  ),
  tr: ({ className, children, ...props }) => (
    <tr
      className={cn(
        "transition-colors hover:bg-[var(--surface-elevated)]/50",
        className
      )}
      {...props}
    >
      {children}
    </tr>
  ),
  th: ({ className, children, ...props }) => (
    <th
      className={cn(
        "border-r border-[var(--border)] last:border-r-0 px-3 py-2 font-semibold text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </th>
  ),
  td: ({ className, children, ...props }) => (
    <td
      className={cn(
        "border-r border-[var(--border)] last:border-r-0 px-3 py-2 align-top text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </td>
  ),
  blockquote: ({ className, children, ...props }) => (
    <blockquote
      className={cn(
        "my-3 rounded-r-[8px] border-l-[3px] border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_8%,var(--surface))] px-4 py-2.5 text-[var(--text-secondary)] [&>p]:text-[var(--text-secondary)]",
        className
      )}
      {...props}
    >
      {children}
    </blockquote>
  ),
  hr: ({ className, ...props }) => (
    <hr
      className={cn("my-5 border-0 border-t border-[var(--border)]", className)}
      {...props}
    />
  ),
  a: ({ className, children, href, ...props }) => (
    <a
      href={href}
      target={href?.startsWith("#") ? undefined : "_blank"}
      rel={href?.startsWith("#") ? undefined : "noopener noreferrer"}
      className={cn(
        "font-medium text-[var(--primary)] underline decoration-[var(--primary)]/40 underline-offset-2 transition-colors hover:decoration-[var(--primary)]",
        className
      )}
      {...props}
    >
      {children}
    </a>
  ),
};

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  return (
    <div
      className={cn(
        "min-w-0 break-words text-[var(--text-primary)]",
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={markdownComponents}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
