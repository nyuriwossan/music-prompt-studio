import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { loadKB } from './data/kb';
import './styles.css';

function Boot() {
  const [state, setState] = useState<{ ready: boolean; error?: string; App?: any }>({ ready: false });
  useEffect(() => {
    Promise.all([loadKB('./data/'), import('./ui/App')])
      .then(([, m]) => setState({ ready: true, App: m.App }))
      .catch((e) => setState({ ready: false, error: String(e?.message || e) }));
  }, []);
  if (state.error)
    return (
      <div className="boot error" role="alert">
        <h1>音楽プロンプト工房</h1>
        <p>データを読み込めませんでした：{state.error}</p>
        <button type="button" className="btn" onClick={() => location.reload()}>再読み込み</button>
      </div>
    );
  if (!state.ready)
    return (
      <div className="boot" role="status" aria-live="polite">
        <p className="boot-logo" aria-hidden>♪</p>
        <p>音楽プロンプト工房を準備しています…</p>
      </div>
    );
  const App = state.App;
  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boot />
  </StrictMode>,
);
