import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './i18n';
import './styles.css';
import { App } from './App';
import { useApp } from './store';
import { loadProject } from './project/fs';
import * as schema from './project/schema';

// Dev-only test hook (stripped from production builds).
if (import.meta.env.DEV) Object.assign(window, { __pco: { useApp, loadProject, schema } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
