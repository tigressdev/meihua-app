/** Wine seal with the real, checked glyph 梅 set in type (no drawn pseudo-characters). */
export function Seal({ glyph = '梅', size = 40 }: { glyph?: string; size?: number }) {
  return (
    <svg className="seal" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect x="1.5" y="1.5" width="37" height="37" rx="5" className="seal-bg" />
      <text x="20" y="21" textAnchor="middle" dominantBaseline="central" lang="zh-CN" className="seal-glyph">
        {glyph}
      </text>
    </svg>
  );
}
