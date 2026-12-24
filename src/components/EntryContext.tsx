import { useMemo } from 'react';
import { useContent } from '../content/ContentProvider';
import type { Trilingual } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import glossJson from '../meihuaUX/gloss.json';
import relationsJson from '../meihuaUX/relations.json';
import { LexemeList } from './InlineLexeme';

const GLOSS = glossJson as Record<string, Trilingual>;
const RELATIONS = relationsJson as [string, string, string][];

/** What the quick look at a word leaves out: its note in context and the signs and phrases joined to it by hand. */
export function EntryContext({ id }: { id: string }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const near = useMemo(() => RELATIONS.filter((r) => r[0] === id && (r[1] === 'sign' || r[1] === 'phrase') && c.entries.has(r[2])).map((r) => r[2]), [c, id]);
  const note = GLOSS[id];
  if (!note && !near.length) return null;
  return (
    <section aria-labelledby="here-h">
      <h2 id="here-h">{t('glossHere')}</h2>
      {note && <p lang={locale}>{pick(note)}</p>}
      {near.length > 0 && <LexemeList ids={near} label={t('glossHere')} />}
    </section>
  );
}
