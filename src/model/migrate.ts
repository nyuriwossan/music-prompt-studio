// 保存データの検証・移行。将来のデータ形式変更に備え、version に応じて順に移行する。
import type { Project } from './types';
import { createProject, defaultGlobal, defaultSectionSettings, PROJECT_VERSION, APP_VERSION, uid } from './defaults';

export interface ImportResult {
  ok: boolean;
  project?: Project;
  warnings: string[];
  error?: string;
}

const MIGRATIONS: Record<number, (p: any) => any> = {
  // 例: 1: (p) => { ...; p.version = 2; return p; }
};

function deepFill(target: any, defaults: any) {
  for (const [k, v] of Object.entries(defaults)) {
    if (target[k] === undefined) target[k] = structuredClone(v);
    else if (v && typeof v === 'object' && !Array.isArray(v) && typeof target[k] === 'object' && target[k] && !('m' in (v as any))) deepFill(target[k], v);
  }
}

export function migrateProject(raw: unknown): ImportResult {
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') return { ok: false, warnings, error: 'JSONの形式が正しくありません' };
  let p: any = structuredClone(raw);
  if (p.format !== 'music-prompt-studio/project') return { ok: false, warnings, error: '音楽プロンプト工房のプロジェクトファイルではありません（format が一致しません）' };
  if (typeof p.version !== 'number') return { ok: false, warnings, error: 'バージョン情報がありません' };
  if (p.version > PROJECT_VERSION) return { ok: false, warnings, error: `このファイルは新しい形式（v${p.version}）です。アプリを更新してください` };
  while (p.version < PROJECT_VERSION) {
    const m = MIGRATIONS[p.version];
    if (!m) return { ok: false, warnings, error: `v${p.version} からの移行手順がありません` };
    p = m(p);
    warnings.push(`データ形式を v${p.version} に移行しました`);
  }
  const base = createProject();
  deepFill(p, { ...base, global: defaultGlobal() });
  if (!Array.isArray(p.tracks)) p.tracks = [];
  if (!Array.isArray(p.sections) || !p.sections.length) {
    p.sections = base.sections;
    warnings.push('区間が無かったため、初期区間を作成しました');
  }
  for (const s of p.sections) {
    if (!s.id) s.id = uid('sec');
    if (!s.s) s.s = defaultSectionSettings();
    deepFill(s.s, defaultSectionSettings());
    if (!s.length) s.length = { mode: 'auto' };
    if (!s.transition) s.transition = { m: 'auto' };
  }
  for (const t of p.tracks) {
    if (!t.id) t.id = uid('trk');
    if (!t.settings) t.settings = {};
    if (!t.instrument || typeof t.instrument.text !== 'string') return { ok: false, warnings, error: '楽器トラックの形式が正しくありません' };
  }
  const tids = new Set(p.tracks.map((t: any) => t.id));
  const sids = new Set(p.sections.map((s: any) => s.id));
  let pruned = 0;
  for (const k of Object.keys(p.cells || {})) {
    const [t, s] = k.split('|');
    if (!tids.has(t) || !sids.has(s)) {
      delete p.cells[k];
      pruned++;
    }
  }
  if (pruned) warnings.push(`参照先のない楽器構成データ ${pruned} 件を整理しました`);
  p.appVersion = APP_VERSION;
  return { ok: true, project: p as Project, warnings };
}

export function exportProject(p: Project): string {
  return JSON.stringify({ ...p, exportedAt: new Date().toISOString() }, null, 2);
}
