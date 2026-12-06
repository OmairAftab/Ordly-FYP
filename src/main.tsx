import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, useLocation } from 'react-router-dom';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/newsreader/latin-400-italic.css';
import { AppProvider } from './v2/store';
import { AppV2 } from './v2/App';
import { SecureWorkspace } from './secure/Workspace';
import { ErrorBoundary } from './components/ui';
import './styles.css';
import './v2/styles.css';
import './secure/styles.css';

function WorkspaceRouter() {
  const { pathname } = useLocation();
  if (pathname === '/secure' || pathname === '/invite/accept') return <SecureWorkspace />;
  return (
    <AppProvider>
      <AppV2 />
    </AppProvider>
  );
}
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <WorkspaceRouter />
      </ErrorBoundary>
    </BrowserRouter>
  </React.StrictMode>,
);
