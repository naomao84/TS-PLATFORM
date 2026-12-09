import './polyfills';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import HullOutfApp from './HullOutfApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <HullOutfApp />
    </ErrorBoundary>
  </StrictMode>,
);
