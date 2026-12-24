import { BookOpenCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLocale } from '../i18n/locale';
import type { Mode } from '../learning/planner';

export const PRACTICE = '/dictionary/review';

/** Address of a practice about something. Keeps the way back to where the reader came from. */
export function practicePath(mode: Mode, id?: string, ret?: string | null): string {
  const q = new URLSearchParams({ modo: mode, ...(id ? { id } : {}), ...(ret ? { ret } : {}) });
  return `${PRACTICE}?${q}`;
}

export function PracticeLink({ mode, id, ret }: { mode: Mode; id?: string; ret?: string }) {
  const { t } = useLocale();
  const [params] = useSearchParams();
  return (
    <Link className="practice-link" to={practicePath(mode, id, ret ?? params.get('ret'))}>
      <BookOpenCheck size={20} strokeWidth={1.7} aria-hidden="true" /> {t(`px_do_${mode}`)}
    </Link>
  );
}
