import './polyfills';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import PdfProcessorApp from './PdfProcessorApp';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <PdfProcessorApp />
    </ErrorBoundary>
  </StrictMode>,
);
