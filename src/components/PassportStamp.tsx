/** A passport stamp set in type with the real, checked city name from journey.json. */
export function PassportStamp({ text, n, faded = false }: { text: string; n?: number; faded?: boolean }) {
  return (
    <span className={`pstamp ${faded ? 'pstamp-faded' : ''}`} aria-hidden="true">
      {n !== undefined && <span className="pstamp-n">{n}</span>}
      <span className="pstamp-text" lang="zh-CN">
        {text}
      </span>
    </span>
  );
}
