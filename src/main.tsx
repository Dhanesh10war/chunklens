import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { RootErrorBoundary } from './components/ui/RootErrorBoundary';
import './index.css';

// Pre-warm BPE tokenizer in browser idle time for zero first-interaction latency
if (typeof window !== 'undefined') {
  const scheduleWarmup =
    'requestIdleCallback' in window
      ? (window as unknown as { requestIdleCallback: (cb: () => void) => void }).requestIdleCallback
      : (cb: () => void) => setTimeout(cb, 100);

  scheduleWarmup(() => {
    import('./engine/tokenizers/tokenizer').then(({ warmupTokenizer }) => {
      warmupTokenizer('o200k_base');
    });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </React.StrictMode>
);
