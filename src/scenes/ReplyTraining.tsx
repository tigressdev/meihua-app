import { useId, useState } from 'react';
import { ListenFace } from '../audio/ListenButton';
import { useClip } from '../audio/useClip';
import { Icon } from '../components/Icon';
import { Reading } from '../components/Reading';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { useGloss } from '../practice/gloss';

/**
 * Listening practice beside a phrase of the traveller: what the other person may answer. The first tap opens it and
 * plays the sound; the writing, its reading and the translation wait for the second. Closing it, or going to another
 * phrase, ends the sound. The answer is an example to be understood, so it
 * has no card, no bookmark and no place among the traveller's phrases. Give it the phrase as `key`: another phrase
 * starts closed again.
 */
export function ReplyTraining({ reply }: { reply: Entry }) {
  const { t } = useLocale();
  const { lang, gloss } = useGloss();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const clip = useClip(reply.id);
  return (
    <div className="reply">
      <button
        type="button"
        className="text-btn reply-ask"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
          setShown(false);
          // Within the tap itself: phones refuse a sound that starts later.
          if (open) clip.stop();
          else if (clip.url) clip.toggle();
        }}
      >
        {t('sc_reply')}
        <Icon of="next" size={16} className="lexeme-chevron" />
      </button>
      <div id={id} className="reply-box" hidden={!open}>
        {open && (
          <>
            <div className="acts">
              {/* The name of the button must not give the answer away. */}
              <ListenFace clip={clip} label={shown ? reply.text['zh-CN'] : t('sc_reply')} wide />
              <button type="button" className="act" aria-expanded={shown} onClick={() => setShown(!shown)}>
                {t('sc_reveal')}
              </button>
            </div>
            <div className="reply-text" aria-live="polite">
              {shown && <Reading zh={reply.text['zh-CN']} guide={reply.guide} tones={reply.tone} />}
              {shown && (
                <p className="reply-gloss" lang={lang}>
                  {gloss(reply.text)}
                </p>
              )}
            </div>
            <p className="muted small">{t('sc_replyNote')}</p>
          </>
        )}
      </div>
    </div>
  );
}
