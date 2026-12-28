import { Icon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { useLocale } from '../i18n/locale';
import { label, STEPS, TOUR } from './copy';
import { closeTour, setHint, useTour } from './state';
import { useOpenTour } from './TourHost';

/** On the dictionary, for a tour that was cut short: a line that offers the rest and never opens anything by itself. */
export function TourResume() {
  const { t, locale } = useLocale();
  const { saved, open } = useTour();
  const show = useOpenTour();
  if (open || saved?.status !== 'started') return null;
  return (
    <aside className="mh-tour-resume" aria-label={label('name', locale)}>
      <span>
        {label('name', locale)}
        <span className="muted small">{label('step', locale, { n: saved.step + 1, m: STEPS })}</span>
      </span>
      <button type="button" className="btn btn-small" onClick={() => show(saved.step)}>
        {label('resume', locale)}
      </button>
      <IconButton icon="close" label={t('close')} onClick={() => closeTour('dismissed')} />
    </aside>
  );
}

/** In the preferences, at any time: begin, go on, or see it again. */
export function TourSetting() {
  const { locale } = useLocale();
  const { saved } = useTour();
  const show = useOpenTour();
  const text = TOUR[locale];
  const half = saved?.status === 'started';
  const seen = saved?.status === 'completed' || (saved?.status === 'dismissed' && saved.step > 0);
  return (
    <div className="settings-row">
      <span>
        {label('name', locale)}
        {half && <span className="muted small settings-hint">{label('step', locale, { n: saved.step + 1, m: STEPS })}</span>}
      </span>
      <button
        type="button"
        className="btn"
        onClick={(e) => {
          // Safari does not focus a button that is clicked, and the tour gives the focus back to whatever had it.
          e.currentTarget.focus({ preventScroll: true });
          show(half ? saved.step : 0);
        }}
      >
        {half ? label('resume', locale) : seen ? text.again : text.steps[0].go}
      </button>
    </div>
  );
}

/** On the card the tour led to: what Save and Map do. It presses neither, and goes away for good when closed. */
export function TourHint({ placeId }: { placeId: string }) {
  const { t, locale } = useLocale();
  const { hint } = useTour();
  if (hint !== placeId) return null;
  return (
    <aside className="mh-tour-hint" aria-label={label('hints', locale)}>
      <ul>
        <li>
          <Icon of="bookmark" size={18} />
          <span>
            <b>{t('jg_save')}:</b> {label('hintSave', locale)}
          </span>
        </li>
        <li>
          <Icon of="map" size={18} />
          <span>
            <b>{t('jg_map')}:</b> {label('hintMap', locale)}
          </span>
        </li>
      </ul>
      <IconButton
        icon="close"
        label={t('close')}
        onClick={(e) => {
          e.currentTarget.closest('.jg-place')?.querySelector<HTMLElement>('.jg-place-btn')?.focus({ preventScroll: true });
          setHint(null);
        }}
      />
    </aside>
  );
}
