import type { ReactNode } from 'react';

/** The characters inside a sentence of another language, marked as Chinese for the voice and the typeface. */
export const withChinese = (text: string) => text.split(/(\p{Script=Han}+)/u).map((part, i) => (i % 2 ? <Zh key={i}>{part}</Zh> : part));

/** Simplified Chinese text with zh-CN language metadata. */
export function Zh({ children, className, as: Tag = 'span' }: { children: ReactNode; className?: string; as?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'div' }) {
  return (
    <Tag lang="zh-CN" className={className}>
      {children}
    </Tag>
  );
}
