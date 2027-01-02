// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { noteOwnAddress } from './engine/addressPlan.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PageGuard } from './components/layout/PageGuard.tsx';
import { startPagesAtTop } from './lib/hashNav.ts';
import { startFoldMotion } from './lib/foldMotion.ts';
import { hasService } from './lib/service.ts';
import { keepPreparing } from './store/preparing.ts';
import { startAskingForVms } from './store/askForVms.ts';
import { startLookOnly } from './store/lookOnly.ts';
// Fonts bundled with the app (v1.11 item 3): no request leaves it. Latin holds every letter
// English and German use (ä, ö, ü, ß included).
import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

// Offline support (PLAN.md v1.6 item 7): only the built app has a service worker, and not
// behind a login, as its copy would open without one.
if (import.meta.env.PROD && !hasService && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Without it the app still works, just not offline.
    });
  });

startLookOnly();
startAskingForVms();
startFoldMotion();
startPagesAtTop();
keepPreparing();
if (hasService) noteOwnAddress(window.location.origin);
createRoot(root).render(
  <StrictMode>
    <PageGuard about="">
      <App />
    </PageGuard>
  </StrictMode>,
);
