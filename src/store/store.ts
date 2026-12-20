// アプリ状態（単一の共通楽曲設計データ）・Undo/Redo・自動保存。
// 制作データは端末内（localStorage）にのみ保存し、外部へ送信しない。
import { useSyncExternalStore } from 'react';
import type { Project, Settings, UiMode } from '../model/types';
import { createProject, uid } from '../model/defaults';
import { migrateProject } from '../model/migrate';

export type Screen = 'start' | 'basic' | 'library' | 'tracks' | 'structure' | 'time' | 'dictionary' | 'output' | 'projects' | 'help';

export interface ProjectMeta {
  id: string;
  name: string;
  updatedAt: string;
}
export interface State {
  project: Project;
  settings: Settings;
  past: Project[];
  future: Project[];
  projects: ProjectMeta[];
  screen: Screen;
  toast: string | null;
  storageOk: boolean;
  dictFocus?: string;
  ask: { msg: string; resolve: (v: boolean) => void } | null;
}

const KEY_INDEX = 'mps:index';
const KEY_SETTINGS = 'mps:settings';
const KEY_P = (id: string) => `mps:p:${id}`;
const HISTORY_MAX = 100;

const mem = new Map<string, string>();
function lsGet(k: string): string | null {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return mem.get(k) ?? null;
  }
}
function lsSet(k: string, v: string): boolean {
  try {
    window.localStorage.setItem(k, v);
    return true;
  } catch {
    mem.set(k, v);
    return false;
  }
}
function lsDel(k: string) {
  try {
    window.localStorage.removeItem(k);
  } catch {
    mem.delete(k);
  }
}

function loadSettings(): Settings {
  const d: Settings = { mode: 'easy', theme: 'auto', volume: 0.7, onboarded: false };
  try {
    return { ...d, ...JSON.parse(lsGet(KEY_SETTINGS) || '{}') };
  } catch {
    return d;
  }
}
function loadIndex(): ProjectMeta[] {
  try {
    return JSON.parse(lsGet(KEY_INDEX) || '[]');
  } catch {
    return [];
  }
}
export function loadProjectById(id: string): Project | null {
  const raw = lsGet(KEY_P(id));
  if (!raw) return null;
  try {
    const r = migrateProject(JSON.parse(raw));
    return r.ok ? r.project! : null;
  } catch {
    return null;
  }
}

function initState(): State {
  const settings = loadSettings();
  const projects = loadIndex();
  let project: Project | null = null;
  if (settings.lastProjectId) project = loadProjectById(settings.lastProjectId);
  let storageOk = true;
  try {
    window.localStorage.setItem('mps:probe', '1');
    window.localStorage.removeItem('mps:probe');
  } catch {
    storageOk = false;
  }
  return {
    project: project || createProject(),
    settings,
    past: [],
    future: [],
    projects,
    screen: project ? 'basic' : 'start',
    toast: null,
    storageOk,
    ask: null,
  };
}

let state: State = typeof window === 'undefined' ? ({} as State) : initState();
const listeners = new Set<() => void>();
function emit() {
  for (const l of listeners) l();
}
function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  emit();
}
export const getState = () => state;
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
    () => sel(state),
  );
}
/** テスト用：状態を初期化 */
export function resetStore(p?: Project) {
  state = { ...initState(), project: p || createProject(), past: [], future: [] };
  emit();
}

// ---------- 保存 ----------
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let projectTouched = false;
function persistProject(p: Project) {
  const ok = lsSet(KEY_P(p.id), JSON.stringify(p));
  const idx = loadIndex().filter((m) => m.id !== p.id);
  idx.unshift({ id: p.id, name: p.name, updatedAt: p.updatedAt });
  lsSet(KEY_INDEX, JSON.stringify(idx));
  saveSettings({ lastProjectId: p.id });
  set({ projects: idx, storageOk: ok && state.storageOk });
}
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persistProject(state.project), 400);
}
export function flushSave() {
  if (saveTimer) clearTimeout(saveTimer);
  if (projectTouched) persistProject(state.project);
}
export function saveSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  lsSet(KEY_SETTINGS, JSON.stringify(settings));
  set({ settings });
}

// ---------- 編集 ----------
let lastCoalesce: { key: string; t: number } | null = null;
export function update(fn: (draft: Project) => void, opts: { coalesce?: string } = {}) {
  const before = state.project;
  const draft = structuredClone(before);
  fn(draft);
  draft.updatedAt = new Date().toISOString();
  const now = Date.now();
  const coalesce = opts.coalesce && lastCoalesce && lastCoalesce.key === opts.coalesce && now - lastCoalesce.t < 1200;
  lastCoalesce = opts.coalesce ? { key: opts.coalesce, t: now } : null;
  const past = coalesce ? state.past : [...state.past, before].slice(-HISTORY_MAX);
  projectTouched = true;
  set({ project: draft, past, future: [] });
  scheduleSave();
}
export function undo() {
  const past = state.past;
  if (!past.length) return;
  const prev = past[past.length - 1];
  set({ project: prev, past: past.slice(0, -1), future: [state.project, ...state.future] });
  lastCoalesce = null;
  scheduleSave();
}
export function redo() {
  const [next, ...rest] = state.future;
  if (!next) return;
  set({ project: next, past: [...state.past, state.project], future: rest });
  lastCoalesce = null;
  scheduleSave();
}

export function setScreen(screen: Screen, dictFocus?: string) {
  set({ screen, dictFocus });
  if (typeof window !== 'undefined') window.scrollTo?.(0, 0);
}
export function setMode(mode: UiMode) {
  saveSettings({ mode });
}
export function toast(msg: string) {
  set({ toast: msg });
  setTimeout(() => {
    if (state.toast === msg) set({ toast: null });
  }, 2600);
}

// ---------- プロジェクト管理 ----------
export function openNewProject(p: Project, screen: Screen = 'basic') {
  flushSave();
  projectTouched = true;
  set({ project: p, past: [], future: [], screen });
  persistProject(p);
  saveSettings({ onboarded: true });
}
export function openProject(id: string) {
  const p = loadProjectById(id);
  if (!p) {
    toast('プロジェクトを読み込めませんでした');
    return false;
  }
  flushSave();
  set({ project: p, past: [], future: [], screen: 'basic' });
  saveSettings({ lastProjectId: id });
  return true;
}
export function renameProject(id: string, name: string) {
  if (state.project.id === id) update((d) => (d.name = name));
  else {
    const p = loadProjectById(id);
    if (!p) return;
    p.name = name;
    p.updatedAt = new Date().toISOString();
    persistProject(p);
    if (state.project.id !== id) saveSettings({ lastProjectId: state.project.id });
  }
}
export function duplicateProject(id: string) {
  const src = id === state.project.id ? state.project : loadProjectById(id);
  if (!src) return;
  const p = structuredClone(src);
  p.id = uid('prj');
  p.name = src.name + '（複製）';
  p.createdAt = p.updatedAt = new Date().toISOString();
  const cur = state.project.id;
  persistProject(p);
  saveSettings({ lastProjectId: cur });
  toast('複製しました');
}
export function deleteProject(id: string) {
  lsDel(KEY_P(id));
  const idx = loadIndex().filter((m) => m.id !== id);
  lsSet(KEY_INDEX, JSON.stringify(idx));
  set({ projects: idx });
  if (state.project.id === id) {
    const next = idx[0] ? loadProjectById(idx[0].id) : null;
    projectTouched = false;
    set({ project: next || createProject(), past: [], future: [], screen: next ? 'basic' : 'start' });
    if (next) saveSettings({ lastProjectId: next.id });
  }
}
export function importProjectJSON(text: string): { ok: boolean; msg: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, msg: 'JSONとして読み込めませんでした' };
  }
  const r = migrateProject(raw);
  if (!r.ok) return { ok: false, msg: r.error! };
  const p = r.project!;
  if (loadIndex().some((m) => m.id === p.id)) {
    p.id = uid('prj');
    p.name += '（読み込み）';
  }
  openNewProject(p);
  return { ok: true, msg: ['読み込みました', ...r.warnings].join('。') };
}

/** アプリ内の確認ダイアログ（埋め込み環境では window.confirm が使えないため） */
export function ask(msg: string): Promise<boolean> {
  return new Promise((resolve) => {
    set({
      ask: {
        msg,
        resolve: (v) => {
          set({ ask: null });
          resolve(v);
        },
      },
    });
  });
}
