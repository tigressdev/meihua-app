import type { ReactNode } from 'react';

/** Simplified Chinese text with zh-CN language metadata. */
export function Zh({ children, className, as: Tag = 'span' }: { children: ReactNode; className?: string; as?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div' }) {
  return (
    <Tag lang="zh-CN" className={className}>
      {children}
    </Tag>
  );
}
