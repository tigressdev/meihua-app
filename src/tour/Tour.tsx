import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ListenFace } from '../audio/ListenButton';
import { useClip } from '../audio/useClip';
import { LocaleSelect } from '../components/Layout';
import { Seal } from '../components/Seal';
import { say } from '../components/Toaster';
import { Zh } from '../components/Zh';
import { useContent, useSoft } from '../content/ContentProvider';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { guide } from '../journeyGuide/data';
import { JOURNEY_GUIDE } from '../journeyGuide/flag';
import { useJournal } from '../journeyGuide/store/journal';
import { label, STEPS, TOUR, type Step } from './copy';
import { hillOf, NAME, NANJING, onRoute } from './places';
import { closeTour, currentTour, saveTour, setHint, useTour } from './state';
import { onTourEntry, useTourEntry } from './TourHost';

const art = (file: string) => `${import.meta.env.BASE_URL}art/${file}`;
const XIAOMEI = art('tour-xiaomei.webp');

/**
 * The first visit, over the page that was already there. A native modal dialog: only while it is open does the focus
 * stay inside, Escape leaves it, and the focus goes back to where it was.
 */
export default function Tour() {
  const c = useContent();
  useSoft('DICTIONARY');
  const { t, locale, pick } = useLocale();
  const { saved } = useTour();
  const step: Step = saved?.step ?? 0;
  const { ready, plan } = useJournal();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const enter = useTourEntry();
  const box = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const text = TOUR[locale];
  const page = text.steps[step];

  const drawing = (id: string) => (c.artApproved.has(id) ? c.art.get(id) : undefined);
  const branch = drawing('hero');
  const city = drawing('city-02');
  const src = (item?: { path: string }) => (item ? `${import.meta.env.BASE_URL}${item.path.replace(/^public\//, '')}` : undefined);

  /** Every way out: one close, one record, and the history as it was. */
  const left = useRef(false);
  const leave = (status: 'dismissed' | 'completed', to?: string) => {
    if (left.current) return;
    left.current = true;
    const marked = onTourEntry();
    const d = box.current;
    if (d?.open) d.close?.();
    closeTour(status);
    // The invitation came by itself: there is no button to return to.
    if (!to && document.activeElement === document.body) document.getElementById('main')?.focus({ preventScroll: true });
    if (to) void navigate(to, { replace: marked });
    else if (marked) void navigate(-1);
  };

  useEffect(() => {
    left.current = false;
    const d = box.current;
    if (d && !d.open) d.showModal?.();
    title.current?.focus({ preventScroll: true });
  }, []);
  // The drawings of the next steps, from this device or from the app's own server.
  const next = [src(branch), src(city)].filter(Boolean).join();
  useEffect(() => {
    for (const url of next.split(',').filter(Boolean)) new Image().src = url;
  }, [next]);

  // Back, or any other way to another page, closes the tour. The history has already moved: it is left as it is.
  const was = useRef(pathname);
  useEffect(() => {
    const drop = () => {
      if (left.current) return;
      left.current = true;
      if (box.current?.open) box.current.close?.();
      closeTour('dismissed');
    };
    if (was.current !== pathname) drop();
    was.current = pathname;
    const back = () => {
      if (!onTourEntry()) drop();
    };
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [pathname]);

  // A new step is read from its title, at the top. The first drawing already has the focus there.
  const shown = useRef(step);
  useLayoutEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    if (box.current) box.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
  }, [step]);
  const turn = (to: number) => {
    if (step === 0) enter();
    saveTour('started', Math.max(0, Math.min(STEPS - 1, to)) as Step);
  };

  const explore = () => {
    const hill = JOURNEY_GUIDE ? hillOf(guide) : undefined;
    leave('completed', hill ? `/journey/${NANJING}?poi=${hill.id}` : `/journey/${NANJING}`);
    if (hill) setHint(hill.id);
    else say(label('noHill', locale));
  };
  const word = [...c.entries.values()].find((e) => e.id[0] === 'W' && e.text['zh-CN'] === NAME);
  const toDictionary = () => leave('completed', `/dictionary?q=${encodeURIComponent(NAME)}${word ? `&open=${word.id}` : ''}`);

  const go = step === 3 ? explore : () => turn(step + 1);
  const back = step === 0 ? () => leave('dismissed') : step === 3 ? toDictionary : () => turn(step - 1);
  const heading = step === 3 && ready && plan && !onRoute(plan, guide) ? label('offRoute', locale) : page.title;

  return (
    <dialog ref={box} className="mh-tour" aria-labelledby="mh-tour-h" onClose={() => leave('dismissed')}>
      <div className="mh-tour-bar">
        <span className="mh-tour-brand" aria-hidden="true">
          <Seal size={32} /> Meihua
        </span>
        <label htmlFor="mh-tour-lang" className="sr-only">
          {t('lang')}
        </label>
        <LocaleSelect id="mh-tour-lang" />
      </div>
      <div className="mh-tour-step" key={step} data-step={step}>
        {step === 1 ? (
          <Picture src={src(branch)} alt={label('altFlower', locale)} className="mh-tour-branch">
            {/* One flower, circled the way a teacher would with a brush. Its place is the one of the flower in the drawing. */}
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <path d="M58 5C28 1 5 22 5 50s21 46 47 45 44-22 42-47S73 6 47 9" />
            </svg>
          </Picture>
        ) : step === 3 ? (
          <Picture src={src(city)} alt="" className="mh-tour-city" note={label('cityArt', locale)} />
        ) : (
          <Picture src={XIAOMEI} alt={step ? '' : label('altXiaomei', locale)} className="mh-tour-xiaomei" />
        )}
        <div className="mh-tour-text">
          {step === 2 && <Characters gloss={text.gloss} />}
          {step === 3 && (
            <p className="mh-tour-hill" lang="zh-CN">
              <em>{NAME}</em>山
            </p>
          )}
          <h2 id="mh-tour-h" ref={title} tabIndex={-1}>
            {heading}
          </h2>
          <p>
            <WithChinese text={page.body} plain={locale === 'zh-CN'} />
          </p>
          {step === 2 && word && <Sound entry={word} name={pick(word.text)} />}
        </div>
      </div>
      <div className="mh-tour-acts">
        <button type="button" className="btn btn-primary" onClick={go}>
          {page.go}
        </button>
        <button type="button" className="link-btn" onClick={back}>
          {page.back}
        </button>
      </div>
      <div className="mh-tour-foot">
        <p>
          <span aria-hidden="true">
            {step + 1} / {STEPS}
          </span>
          <span className="sr-only">
            {label('name', locale)}: {label('step', locale, { n: step + 1, m: STEPS })}
          </span>
        </p>
        {step > 0 && (
          <button type="button" className="link-btn" onClick={() => leave(currentTour().saved?.step === 3 ? 'completed' : 'dismissed')}>
            {text.exit}
          </button>
        )}
      </div>
    </dialog>
  );
}

/**
 * A drawing keeps its place while it is on the way; what is said or marked on it waits for it. One that is not on the
 * device is left out: the words are enough to go on.
 */
function Picture({ src, alt, className, note, children }: { src?: string; alt: string; className: string; note?: string; children?: ReactNode }) {
  const [state, setState] = useState<'coming' | 'here' | 'gone'>('coming');
  if (!src || state === 'gone') return null;
  const here = state === 'here';
  // Loaded is not painted yet: the caption and the mark wait for the picture itself.
  const paint = (img: HTMLImageElement) => {
    const show = () => setState('here');
    img.decode().then(show, show);
  };
  return (
    <figure className={`mh-tour-art ${className}`}>
      <div>
        <img src={src} alt={alt} decoding="async" onLoad={(e) => paint(e.currentTarget)} onError={() => setState('gone')} />
        {here && children}
      </div>
      {here && note && <figcaption>{note}</figcaption>}
    </figure>
  );
}

/** The two characters of the name. A tap shows what each one means and a second tap hides it; nothing is asked or recorded. */
function Characters({ gloss }: { gloss: { mei: string; hua: string } }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="mh-tour-chars">
      {([['梅', gloss.mei], ['花', gloss.hua]] as const).map(([glyph, meaning]) => (
        <button key={glyph} type="button" aria-expanded={!!open[glyph]} onClick={() => setOpen((o) => ({ ...o, [glyph]: !o[glyph] }))}>
          <Zh>{glyph}</Zh>
          <span className="mh-tour-gloss">{open[glyph] ? meaning : <span aria-hidden="true">+</span>}</span>
        </button>
      ))}
    </div>
  );
}

/** The name as the dictionary says it, with its own recording and its own reading. Without a recording only the reading stays. */
function Sound({ entry, name }: { entry: Entry; name: string }) {
  const { readingHelp } = useLocale();
  const clip = useClip(entry.id);
  return (
    <p className="mh-tour-sound" data-audio={clip.known && !clip.url ? 'missing' : undefined}>
      {!(clip.known && !clip.url) && <ListenFace clip={clip} label={`${NAME}, ${name}`} wide />}
      <span>
        <Zh>{NAME}</Zh>
        {readingHelp !== 'none' && (
          <span className="lexeme-guide" lang={readingHelp}>
            {entry.guide[readingHelp]}
          </span>
        )}
      </span>
    </p>
  );
}

/** The characters inside a sentence of another language, marked as Chinese for the voice and the typeface. */
function WithChinese({ text, plain }: { text: string; plain: boolean }) {
  if (plain) return text;
  return text.split(/(\p{Script=Han}+)/u).map((part, i) => (i % 2 ? <Zh key={i}>{part}</Zh> : part));
}
