import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './lib/auth';
import { LangProvider } from './lib/i18n';
import { ToastProvider } from './components/ui';
import './styles/base.css';
import './styles/app.css';

declare global {
  interface Window {
    __unnatiBooted?: boolean;
    __unnatiBootFail?: (reason?: string) => void;
  }
}

/* text-size preference is applied before first paint so nothing jumps */
document.documentElement.setAttribute(
  'data-textsize',
  localStorage.getItem('unnati.textsize') || 'normal',
);

/** wipe anything this device cached, then start clean at the login screen */
export function clearDeviceCache() {
  const done = () => {
    try {
      localStorage.removeItem('unnati.token');
      localStorage.removeItem('unnati.member');
    } catch {
      /* storage can be blocked; the reload below still helps */
    }
    location.replace('/login?fresh=' + Date.now());
  };
  try {
    if (window.caches?.keys) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .then(() => navigator.serviceWorker?.getRegistrations?.())
        .then((regs) => Promise.all((regs || []).map((r) => r.unregister())))
        .then(done, done);
      return;
    }
  } catch {
    /* fall through */
  }
  done();
}

/** A render error must never leave a blank screen — show what happened and how to recover. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('UNNATI render error:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="page" style={{ maxWidth: 560, paddingTop: 60 }}>
        <div className="card card-pad">
          <div className="eyebrow">Something went wrong</div>
          <h2 style={{ margin: '8px 0 6px' }}>This screen could not be drawn</h2>
          <p className="small muted" style={{ marginBottom: 14 }}>
            The data is safe on the server. Reloading usually fixes it; if it keeps happening, clear
            this device&rsquo;s cached copy.
          </p>
          <pre
            className="small"
            style={{
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              background: 'var(--cream)',
              padding: 10,
              borderRadius: 8,
              marginBottom: 14,
              maxHeight: 140,
              overflow: 'auto',
            }}
          >
            {this.state.error.message}
          </pre>
          <div className="row gap-8 wrap">
            <button className="btn btn-primary" onClick={() => location.reload()}>
              Reload
            </button>
            <button className="btn" onClick={clearDeviceCache}>
              Clear cache &amp; sign in again
            </button>
          </div>
        </div>
      </div>
    );
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <LangProvider>
          <ToastProvider>
            <AuthProvider>
              <App />
            </AuthProvider>
          </ToastProvider>
        </LangProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
);

window.__unnatiBooted = true;

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
