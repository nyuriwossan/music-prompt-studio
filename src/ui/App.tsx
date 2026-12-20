import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStore, setScreen, setMode, undo, redo, update, type Screen, flushSave } from '../store/store';
import { ask } from '../store/store';
import { MODE_LABEL, hiddenActive } from '../model/modes';
import type { UiMode } from '../model/types';
import { checkConflicts } from '../engine/conflicts';
import { getKB } from '../data/kb';
import { Sheet } from './common';
import { StartScreen } from './StartScreen';
import { BasicSettings } from './BasicSettings';
import { InstrumentLibrary } from './InstrumentLibrary';
import { TrackEditor } from './TrackEditor';
import { StructureEditor } from './StructureEditor';
import { TimeLoop } from './TimeLoop';
import { Dictionary } from './Dictionary';
import { Output } from './Output';
import { Projects } from './Projects';
import { HelpScreen } from './HelpScreen';
import { stopAudio } from '../audio/engine';

const I = (d: string) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
export const NAV: { id: Screen; label: string; short: string; icon: ReactNode }[] = [
  { id: 'basic', label: '基本設定', short: '基本', icon: I('M4 6h16M4 12h10M4 18h7M17 15l3 3-3 3') },
  { id: 'library', label: '楽器ライブラリ', short: '楽器', icon: I('M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z') },
  { id: 'tracks', label: '楽器構成エディター', short: '編成表', icon: I('M3 5h18v14H3zM3 10h18M3 15h18M8 5v14') },
  { id: 'structure', label: '楽曲構成エディター', short: '構成', icon: I('M3 18l4-6 4 3 4-8 6 11M3 21h18') },
  { id: 'time', label: '時間・ループ', short: '時間', icon: I('M12 7v5l3 2M21 12a9 9 0 1 1-3-6.7M21 4v4h-4') },
  { id: 'dictionary', label: '音楽知識辞典', short: '辞典', icon: I('M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-5a3 3 0 0 0-3 3') },
  { id: 'output', label: 'プロンプト出力', short: '出力', icon: I('M4 20h4l10-10-4-4L4 16zM13 7l4 4') },
  { id: 'projects', label: '保存プロジェクト', short: '保存', icon: I('M5 3h11l3 3v15H5zM8 3v6h8V3M8 21v-7h8v7') },
  { id: 'help', label: '使い方・設定', short: '使い方', icon: I('M12 18h.01M9.1 9a3 3 0 1 1 4.2 2.8c-.8.4-1.3 1.1-1.3 2V14M12 22a10 10 0 1 1 0-20 10 10 0 0 1 0 20z') },
];

function ModeSwitch() {
  const mode = useStore((s) => s.settings.mode);
  return (
    <div className="mode-switch" role="radiogroup" aria-label="操作モード">
      {(['easy', 'detail', 'expert'] as UiMode[]).map((m) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
          {MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}

function HiddenBanner() {
  const project = useStore((s) => s.project);
  const mode = useStore((s) => s.settings.mode);
  const list = useMemo(() => hiddenActive(project, mode), [project, mode]);
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const active = list.filter((x) => !x.off).length;
  return (
    <>
      <div className="hidden-banner" role="status">
        <span>
          このモードで非表示の上位設定が <strong>{list.length}件</strong> あります
          {active ? `（うち${active}件は出力に反映中）` : '（すべて無効化中）'}
        </span>
        <button type="button" className="btn small" onClick={() => setOpen(true)}>
          確認・無効化
        </button>
      </div>
      {open && (
        <Sheet title="非表示の上位設定" onClose={() => setOpen(false)}>
          <p className="note">モードを変えても設定は消えません。ここで確認・一時無効化・初期化ができます。無効化した設定は値を保持したまま出力されません。</p>
          <ul className="hidden-list">
            {list.map((h) => (
              <li key={h.id}>
                <div>
                  <strong>{h.label}</strong>
                  <small>
                    {h.where}／{MODE_LABEL[h.level]}モードの項目{h.off ? '／無効化中' : '／出力に反映中'}
                  </small>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn small" onClick={() => (setMode(h.level), setOpen(false))}>
                    確認
                  </button>
                  {!/^(tracks|cells)\.|\.length$/.test(h.id) &&
                    (h.off ? (
                      <button type="button" className="btn small" onClick={() => update((d) => h.enable(d))}>
                        有効化
                      </button>
                    ) : (
                      <button type="button" className="btn small" onClick={() => update((d) => h.disable(d))}>
                        無効化
                      </button>
                    ))}
                  <button
                    type="button"
                    className="btn small danger"
                    onClick={async () => {
                      if (await ask(`「${h.label}」（${h.where}）を初期化しますか？元に戻す（Undo）で復元できます。`)) update((d) => h.reset(d));
                    }}
                  >
                    初期化
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

function ConflictBadge() {
  const project = useStore((s) => s.project);
  const list = useMemo(() => checkConflicts(getKB(), project).filter((c) => !project.acks[c.key]), [project]);
  const e = list.filter((c) => c.level === 'error').length;
  const w = list.filter((c) => c.level === 'warning').length;
  if (!e && !w) return null;
  return (
    <button type="button" className={`conflict-badge ${e ? 'err' : 'warn'}`} onClick={() => setScreen('output')} aria-label={`矛盾チェック：エラー${e}件、警告${w}件。出力画面で確認`}>
      {e ? `エラー${e}` : ''}
      {e && w ? '・' : ''}
      {w ? `警告${w}` : ''}
    </button>
  );
}

function AskDialog() {
  const a = useStore((s) => s.ask);
  if (!a) return null;
  return (
    <Sheet title="確認" onClose={() => a.resolve(false)}>
      <p>{a.msg}</p>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => a.resolve(true)}>
          はい
        </button>
        <button type="button" className="btn ghost" onClick={() => a.resolve(false)} data-autofocus>
          キャンセル
        </button>
      </div>
    </Sheet>
  );
}

export function App() {
  const screen = useStore((s) => s.screen);
  const project = useStore((s) => s.project);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const toastMsg = useStore((s) => s.toast);
  const theme = useStore((s) => s.settings.theme);
  const storageOk = useStore((s) => s.storageOk);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      }
    };
    const onHide = () => flushSave();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);
  useEffect(() => {
    stopAudio();
  }, [screen]);

  if (screen === 'start') return <StartScreen />;
  const cur = NAV.find((n) => n.id === screen);
  return (
    <div className="app">
      <a href="#main" className="skip">
        本文へスキップ
      </a>
      <header className="topbar">
        <div className="brand">
          <img className="logo" src="./icons/icon-192.png" alt="" width={34} height={34} />
          <span className="brand-text">
            音楽プロンプト工房
            <small>Music Prompt Studio v1.0.0</small>
          </span>
        </div>
        <button type="button" className="project-name" onClick={() => setScreen('projects')} aria-label={`プロジェクト「${project.name}」。保存プロジェクト画面へ`}>
          {project.name}
        </button>
        <ModeSwitch />
        <div className="history">
          <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="元に戻す">
            ↶
          </button>
          <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} aria-label="やり直す">
            ↷
          </button>
        </div>
        <ConflictBadge />
      </header>
      <nav className="nav" aria-label="画面">
        {NAV.map((n) => (
          <button key={n.id} type="button" data-nav={n.id} className={screen === n.id ? 'on' : ''} aria-current={screen === n.id ? 'page' : undefined} onClick={() => setScreen(n.id)}>
            {n.icon}
            <span className="nav-long">{n.label}</span>
            <span className="nav-short">{n.short}</span>
          </button>
        ))}
      </nav>
      <main id="main" className="main" tabIndex={-1}>
        <h1 className="screen-title">{cur?.label}</h1>
        {!storageOk && <div className="hidden-banner warn">この環境では端末への保存が使えません。作業内容はページを閉じると失われるため、保存画面からJSONで書き出してください。</div>}
        <HiddenBanner />
        {screen === 'basic' && <BasicSettings />}
        {screen === 'library' && <InstrumentLibrary />}
        {screen === 'tracks' && <TrackEditor />}
        {screen === 'structure' && <StructureEditor />}
        {screen === 'time' && <TimeLoop />}
        {screen === 'dictionary' && <Dictionary />}
        {screen === 'output' && <Output />}
        {screen === 'projects' && <Projects />}
        {screen === 'help' && <HelpScreen />}
      </main>
      <AskDialog />
      {toastMsg && (
        <div className="toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
