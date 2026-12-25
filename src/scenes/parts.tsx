import { MessagesSquare } from 'lucide-react';
import { AudioButton } from '../audio/AudioButton';
import { LexemeList, studyPath } from '../components/InlineLexeme';
import { Reading } from '../components/Reading';
import { useContent } from '../content/ContentProvider';
import type { Dialogue, Trilingual } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { canShow, savedIdOf } from '../pocket/items';
import { ItemMenu, PocketMenuItem, SaveButton, SaveMenuItem, StudyMenuItem } from '../pocket/SaveButton';
import { ReplyTraining } from './ReplyTraining';
import type { Replies } from './situations';

export interface PhraseGroup {
  id: string;
  title: Trilingual;
  expressionIds: string[];
  /** Words of a study situation, listed under its heading. */
  terms?: string[];
  situation?: string;
}

/** The phrases of a scene under their headings, each with its sound, its card, its menu and what may be answered. */
export function PhraseGroups({ groups, sceneId, onShow, replies }: { groups: PhraseGroup[]; sceneId: string; onShow: (id: string) => void; replies?: Replies }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  return (
    <>
      {groups.map((g) => (
        <section key={g.id} className="phrase-group" aria-labelledby={`g-${g.id}`}>
          <h3 id={`g-${g.id}`} lang={locale}>
            {pick(g.title)}
          </h3>
          {g.terms && <LexemeList ids={g.terms} label={`${t('words')}: ${pick(g.title)}`} ret={`scene:${sceneId}`} />}
          <ul className="phrase-list">
            {g.expressionIds.map((eid) => {
              const e = c.entries.get(eid);
              if (!canShow(e)) return null;
              const reply = replies?.get(eid);
              return (
                <li key={eid} className="phrase-row">
                  <div className="phrase-text">
                    <Reading zh={e.text['zh-CN']} guide={e.guide} tones={e.tone} />
                    {locale !== 'zh-CN' && (
                      <span className="phrase-gloss" lang={locale}>
                        {pick(e.text)}
                      </span>
                    )}
                  </div>
                  <span className="phrase-actions">
                    <AudioButton refId={eid} label={e.text['zh-CN']} />
                    <button type="button" className="btn" onClick={() => onShow(eid)}>
                      {t('show')}
                      <span className="sr-only">: {e.text['zh-CN']}</span>
                    </button>
                    <ItemMenu label={e.text['zh-CN']}>
                      {(close) => (
                        <>
                          <SaveMenuItem id={savedIdOf(c, e)} done={close} />
                          <PocketMenuItem id={savedIdOf(c, e)} done={close} />
                          <StudyMenuItem to={studyPath(eid, `scene:${sceneId}`)} />
                        </>
                      )}
                    </ItemMenu>
                  </span>
                  {reply && <ReplyTraining reply={reply} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </>
  );
}

/**
 * A simulated exchange, opened deliberately. Staff answers (neverAutoShow) appear only here, labelled
 * with the speaker's role, and no turn can become a show card (showCardAllowed is always false).
 */
export function DialogueView({ d }: { d: Dialogue }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  return (
    <div className="dialogue-box" id={d.id}>
      <details className="dialogue">
        <summary>
          <MessagesSquare size={20} strokeWidth={1.7} aria-hidden="true" /> {t('dialogue')}: <span lang={locale}>{pick(d.title)}</span>
        </summary>
        <p className="muted small">{t('dialogueNote')}</p>
        <ol className="dialogue-turns">
          {d.turns.map((turn, i) => {
            const e = c.entries.get(turn.ref);
            if (!e) return null;
            return (
              <li key={i} className={`turn turn-${turn.role}`}>
                <p className="eyebrow">{turn.role === 'staff' ? t('travelStaff') : t('travelTraveller')}</p>
                <Reading zh={e.text['zh-CN']} guide={e.guide} tones={e.tone} />
                {locale !== 'zh-CN' && (
                  <p className="phrase-gloss" lang={locale}>
                    {pick(e.text)}
                  </p>
                )}
                <AudioButton refId={turn.ref} voice={turn.voice} label={e.text['zh-CN']} />
              </li>
            );
          })}
        </ol>
      </details>
      <SaveButton id={`dialogue:${d.id}`} label={pick(d.title)} />
    </div>
  );
}
