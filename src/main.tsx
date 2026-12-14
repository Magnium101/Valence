import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Prevent third-party browser extensions trying to overwrite getter-only window.fetch
// inside sandboxed preview frames from surfacing noisy uncaught error events.
if (typeof window !== 'undefined') {
  window.addEventListener(
    'error',
    (event) => {
      const fromExtension =
        typeof event.filename === 'string' &&
        (event.filename.startsWith('chrome-extension://') ||
          event.filename.startsWith('moz-extension://'));
      if (fromExtension && typeof event.message === 'string' && event.message.includes('fetch')) {
        event.preventDefault();
      }
    },
    true
  );
}

createRoot(document.getElementById('root')!).render(<App />);
