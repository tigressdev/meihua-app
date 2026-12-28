import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/belleza/400.css';
import '@fontsource/marcellus/400.css';
import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import '@fontsource/jost/700.css';
import '@fontsource/parisienne/400.css';
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/cyrillic-400.css';
import '@fontsource/roboto/cyrillic-500.css';
import './styles/fonts.css';
import './styles/app.css';
import './styles/offline.css';
import './styles/pocket.css';
import './styles/connections.css';
import './styles/practice.css';
import './styles/editorial.css';
import './styles/scene.css';
import './styles/lexeme.css';
import './styles/journey.css';
import './journeyGuide/ui/portal.css';
import './styles/v5.css';
import './styles/tour.css';
import './styles/compact.css';
import './styles/atlas.css';
import './styles/boards.css';
import App from './App';
import { appStore } from './content/ContentProvider';
import { domainsForPath } from './content/domains';
import { prepareLocale } from './i18n/locale';
import { preloadPage } from './routes/pages';
import { watchConnection } from './offline/online';
import { startPersistence } from './persistence/start';
import { warmUp } from './warmUp';

// Ask for this page's code and content before React starts, so both travel at the same time.
const { pathname, search } = window.location;
const store = appStore();
void store.load('CORE').catch(() => {});
for (const d of domainsForPath(pathname, search)) void store.load(d).catch(() => {});
preloadPage(pathname);

void prepareLocale().then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);

void startPersistence();
warmUp(store);

// Production only: while developing, a stored copy of the app would hide every change.
if (import.meta.env.PROD) {
  const start = () => {
    void import('./offline/worker').then((m) => m.startWorker());
    watchConnection();
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
