import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

// Offline support (PLAN.md v1.6 item 7): only the built app has a service worker.
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Without it the app still works, just not offline.
    });
  });

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
