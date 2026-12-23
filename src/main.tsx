import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/belleza/400.css';
import '@fontsource/marcellus/400.css';
import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import '@fontsource/parisienne/400.css';
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/noto-sans-sc/400.css';
import 'lxgw-wenkai-webfont/lxgwwenkai-regular.css';
import './styles/app.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
