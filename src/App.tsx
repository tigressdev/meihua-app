import type { ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { ContentProvider, useContent } from './content/ContentProvider';
import { ALL_DOMAINS, type Domain } from './content/domains';
import { Need } from './content/Need';
import { LocaleProvider, useLocale } from './i18n/locale';
import { Layout } from './components/Layout';
import { ScrollToTop } from './components/ScrollToTop';
import { Dictionary } from './routes/Dictionary';
import * as Page from './routes/pages';
import { JOURNEY_GUIDE } from './journeyGuide/flag';
import { TourHost } from './tour/TourHost';

/** A page and the content it cannot do without; extras are asked for inside the page. */
const needs = (page: ReactNode, ...domains: Domain[]) => <Need domains={domains}>{page}</Need>;

/** The app opens on the dictionary, which is also where the search is. Old links to / and /search keep their query. */
function ToDictionary() {
  const { search, hash } = useLocation();
  return <Navigate replace to={{ pathname: '/dictionary', search, hash }} />;
}

function NotFoundPage() {
  const c = useContent();
  const { t, pick } = useLocale();
  const dict = c.nav.primary.find((m) => m.id === 'dictionary');
  return (
    <div className="page">
      <p role="alert">{t('notFound')}</p>
      <Link to="/dictionary">{dict ? pick(dict.label) : t('dictionary')}</Link>
    </div>
  );
}

/** Writing practice is paused (navigation.json flags.writingEnabled=false). Old bookmarks land on the character instead. */
function WritingGate({ glyph = false }: { glyph?: boolean }) {
  const c = useContent();
  const { glyph: g = '' } = useParams();
  const { search, hash } = useLocation();
  if (c.nav.flags.writingEnabled) return needs(glyph ? <Page.WritingPage /> : <Page.WritingIndex />, 'WRITING', 'DICTIONARY');
  return <Navigate replace to={{ pathname: glyph ? `/g/${encodeURIComponent(g)}` : '/hanzi', search, hash }} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ToDictionary />} />
        <Route path="song" element={needs(<Page.Song />, 'MUSIC', 'DICTIONARY')} />
        <Route path="e/:id" element={needs(<Page.EntryPage />, 'DICTIONARY')} />
        <Route path="g/:glyph" element={needs(<Page.GlyphPage />, 'DICTIONARY', 'KNOWLEDGE')} />
        <Route path="routes" element={needs(<Page.RoutesPage />, 'DICTIONARY', 'KNOWLEDGE')} />
        <Route path="journey" element={needs(<Page.Journey />, 'DICTIONARY')} />
        {JOURNEY_GUIDE && <Route path="journey/plan" element={needs(<Page.PlanPage />, 'DICTIONARY')} />}
        {JOURNEY_GUIDE && <Route path="journey/prepare" element={needs(<Page.PreparePage />, 'DICTIONARY')} />}
        <Route path="journey/:id" element={needs(<Page.City />, 'DICTIONARY', 'JOURNEY')} />
        <Route path="passport" element={needs(<Page.Passport />, 'DICTIONARY')} />
        <Route path="travel" element={needs(<Page.Travel />, 'TRAVEL', 'DICTIONARY')} />
        <Route path="travel/:id" element={needs(<Page.SceneView />, 'TRAVEL', 'DICTIONARY')} />
        <Route path="culture" element={needs(<Page.Culture />, 'CULTURE')} />
        <Route path="culture/:key" element={needs(<Page.CultureTopic />, 'CULTURE', 'DICTIONARY')} />
        <Route path="culture/:key/:article" element={needs(<Page.CultureArticle />, 'CULTURE', 'DICTIONARY')} />
        <Route path="search" element={<ToDictionary />} />
        <Route path="review" element={needs(<Page.Review />, ...ALL_DOMAINS)} />
        <Route path="dictionary" element={needs(<Dictionary />, 'DICTIONARY')} />
        <Route path="dictionary/review" element={needs(<Page.Practice />, 'DICTIONARY', 'KNOWLEDGE')} />
        <Route path="hanzi" element={needs(<Page.HanziLab />, 'DICTIONARY')} />
        <Route path="radicals" element={needs(<Page.Radicals />, 'KNOWLEDGE', 'DICTIONARY')} />
        <Route path="radical/:id" element={needs(<Page.RadicalPage />, 'KNOWLEDGE', 'DICTIONARY')} />
        <Route path="pronunciation" element={needs(<Page.Pronunciation />, 'PRONUNCIATION', 'DICTIONARY', 'KNOWLEDGE')} />
        <Route path="writing" element={<WritingGate />} />
        <Route path="writing/:glyph" element={<WritingGate glyph />} />
        <Route path="pocket" element={needs(<Page.Pocket />, 'DICTIONARY')} />
        <Route path="offline" element={<Page.OfflinePage />} />
        <Route path="settings" element={<Page.SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <ContentProvider>
      <LocaleProvider>
        <BrowserRouter>
          <ScrollToTop />
          <AppRoutes />
          <TourHost />
        </BrowserRouter>
      </LocaleProvider>
    </ContentProvider>
  );
}
