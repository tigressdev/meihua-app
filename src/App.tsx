import { lazy } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useContent } from './content/ContentProvider';
import { ContentProvider } from './content/ContentProvider';
import { LocaleProvider, useLocale } from './i18n/locale';
import { Layout } from './components/Layout';
import { Song } from './routes/Song';
import { EntryPage } from './routes/EntryPage';
import { GlyphPage } from './routes/GlyphPage';
import { RoutesPage } from './routes/RoutesPage';
const Journey = lazy(() => import('./routes/Journey').then((m) => ({ default: m.Journey })));
const City = lazy(() => import('./routes/Journey').then((m) => ({ default: m.City })));
const Passport = lazy(() => import('./routes/Journey').then((m) => ({ default: m.Passport })));
const Travel = lazy(() => import('./routes/Travel').then((m) => ({ default: m.Travel })));
const SceneView = lazy(() => import('./routes/Travel').then((m) => ({ default: m.SceneView })));
const Culture = lazy(() => import('./routes/Culture').then((m) => ({ default: m.Culture })));
const CultureTopic = lazy(() => import('./routes/Culture').then((m) => ({ default: m.CultureTopic })));
const CultureArticle = lazy(() => import('./routes/Culture').then((m) => ({ default: m.CultureArticle })));
import { SearchPage } from './routes/Search';
const Review = lazy(() => import('./routes/Review').then((m) => ({ default: m.Review })));
import { Dictionary } from './routes/Dictionary';
import { HanziLab } from './routes/HanziLab';
const Radicals = lazy(() => import('./routes/Radicals').then((m) => ({ default: m.Radicals })));
const RadicalPage = lazy(() => import('./routes/Radicals').then((m) => ({ default: m.RadicalPage })));
const Pronunciation = lazy(() => import('./routes/Pronunciation').then((m) => ({ default: m.Pronunciation })));
const WritingIndex = lazy(() => import('./routes/Writing').then((m) => ({ default: m.WritingIndex })));
const WritingPage = lazy(() => import('./routes/Writing').then((m) => ({ default: m.WritingPage })));
import { ScrollToTop } from './components/ScrollToTop';

/** The app opens on the dictionary. Old links to / keep their query and hash. */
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
  if (c.nav.flags.writingEnabled) return glyph ? <WritingPage /> : <WritingIndex />;
  return <Navigate replace to={{ pathname: glyph ? `/g/${encodeURIComponent(g)}` : '/hanzi', search, hash }} />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<ToDictionary />} />
        <Route path="song" element={<Song />} />
        <Route path="e/:id" element={<EntryPage />} />
        <Route path="g/:glyph" element={<GlyphPage />} />
        <Route path="routes" element={<RoutesPage />} />
        <Route path="journey" element={<Journey />} />
        <Route path="journey/:id" element={<City />} />
        <Route path="passport" element={<Passport />} />
        <Route path="travel" element={<Travel />} />
        <Route path="travel/:id" element={<SceneView />} />
        <Route path="culture" element={<Culture />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="review" element={<Review />} />
        <Route path="dictionary" element={<Dictionary />} />
        <Route path="hanzi" element={<HanziLab />} />
        <Route path="radicals" element={<Radicals />} />
        <Route path="radical/:id" element={<RadicalPage />} />
        <Route path="pronunciation" element={<Pronunciation />} />
        <Route path="writing" element={<WritingGate />} />
        <Route path="writing/:glyph" element={<WritingGate glyph />} />
        <Route path="culture/:key" element={<CultureTopic />} />
        <Route path="culture/:key/:article" element={<CultureArticle />} />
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
        </BrowserRouter>
      </LocaleProvider>
    </ContentProvider>
  );
}
