import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useCarry } from './EntryLink';
import { LexemeList } from './InlineLexeme';
import { Zh } from './Zh';

/**
 * Characters and visible parts. The ones the course teaches are consulted in place; the others have no reading or
 * translation to show, only the list of words where they occur, and stay links to it.
 */
export function GlyphList({ glyphs }: { glyphs: string[] }) {
  const c = useContent();
  const carry = useCarry();
  const [taught, others] = useMemo(() => {
    const once = [...new Set(glyphs)];
    return [once.flatMap((g) => c.byGlyph.get(g) ?? []), once.filter((g) => !c.byGlyph.has(g))];
  }, [c, glyphs]);
  return (
    <>
      <LexemeList items={taught} study />
      {others.length > 0 && (
        <ul className="chips chips-glyphs">
          {others.map((g) => (
            <li key={g}>
              <Link className="glyph-link" to={carry(`/g/${encodeURIComponent(g)}`)}>
                <Zh className="glyph-link-zh">{g}</Zh>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
