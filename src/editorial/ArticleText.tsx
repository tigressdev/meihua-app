import { useEffect, useState } from 'react';
import { Trouble } from '../content/Need';
import type { ContentError } from '../content/store';
import type { Article } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { loadBody } from './body';
import { Blocks } from './Blocks';
import type { ArticleBody } from './schema';

/** The part of a long article that comes in a file of its own. Opened on demand, so the lists stay light. */
export default function ArticleText({ article }: { article: Article }) {
  const { t } = useLocale();
  const src = article.bodySrc!;
  const [body, setBody] = useState<ArticleBody | null>(null);
  const [error, setError] = useState<ContentError | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    let here = true;
    loadBody(src).then(
      (b) => here && setBody(b),
      (e: ContentError) => here && setError(e),
    );
    return () => {
      here = false;
    };
  }, [src, turn]);
  if (body) return <Blocks blocks={body.blocks} article={article} />;
  if (error)
    return (
      <Trouble
        inline
        detail={error.message}
        network={error.reason === 'network'}
        retry={() => {
          setError(null);
          setTurn((n) => n + 1);
        }}
      />
    );
  return (
    <p className="muted loading-line" role="status">
      {t('loading')}
    </p>
  );
}
