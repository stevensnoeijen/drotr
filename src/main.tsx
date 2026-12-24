import { createRoot } from 'react-dom/client';

import { App } from './app';
import { offline } from './engine/offline/offline-client';
import './index.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root element #root not found');
}

createRoot(container).render(<App />);

// Only a deployed build has the worker (see the offline build plugin): in development and in a PR preview, both with
// their changes under test, a cached copy would hide them.
if (import.meta.env.PROD && import.meta.env.VITE_TEST_SCENARIOS !== 'true') {
  // The menu's own files go first.
  addEventListener(
    'load',
    () => void offline.start(`${import.meta.env.BASE_URL}sw.js`)
  );
}
