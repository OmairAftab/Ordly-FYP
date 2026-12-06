import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/newsreader/latin-400-italic.css';
import { SecureWorkspace } from './secure/Workspace';
import { ErrorBoundary } from './components/ui';
import './styles.css';
import './v2/styles.css';
import './secure/styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <SecureWorkspace />
      </ErrorBoundary>
    </BrowserRouter>
  </React.StrictMode>,
);
