// 操作モード（かんたん／こだわり／専門）。モードを変えても設定は消さない。
// 下位モードで非表示になった上位設定を検出し、確認・無効化・初期化できるようにする。
import type { Project, UiMode, Field } from './types';
import { isSet, F } from './defaults';

export const MODE_RANK: Record<UiMode, number> = { easy: 0, detail: 1, expert: 2 };
export const MODE_LABEL: Record<UiMode, string> = { easy: 'かんたん', detail: 'こだわり', expert: '専門' };
export const atLeast = (mode: UiMode, need: UiMode) => MODE_RANK[mode] >= MODE_RANK[need];

export interface FieldDef {
  path: string; // global.xxx / section:<key> / track:settings / cell:role / cell:settings / section:length / section:transition
  label: string;
  level: UiMode;
  screen: string;
}

export const GLOBAL_FIELDS: FieldDef[] = [
  { path: 'global.ensembleRefs', label: '楽器編成（統合DBの編成）', level: 'detail', screen: 'basic' },
  { path: 'global.bpm', label: 'BPM（数値）', level: 'detail', screen: 'basic' },
  { path: 'global.meter', label: '拍子', level: 'expert', screen: 'basic' },
  { path: 'global.key', label: '調性・旋法', level: 'expert', screen: 'basic' },
  { path: 'global.scales', label: '音階・旋法（理論項目）', level: 'expert', screen: 'basic' },
  { path: 'global.harmony', label: 'コード進行', level: 'expert', screen: 'basic' },
  { path: 'global.harmonyRefs', label: '和声（理論項目）', level: 'expert', screen: 'basic' },
  { path: 'global.modulation', label: '転調', level: 'expert', screen: 'basic' },
  { path: 'global.melody', label: '旋律の特徴', level: 'expert', screen: 'basic' },
  { path: 'global.rhythm', label: 'リズムパターン', level: 'expert', screen: 'basic' },
  { path: 'global.articulation', label: 'アーティキュレーション', level: 'expert', screen: 'basic' },
  { path: 'global.dynamics', label: 'ダイナミクス', level: 'expert', screen: 'basic' },
  { path: 'global.techniques', label: '演奏技法（全体）', level: 'expert', screen: 'basic' },
  { path: 'global.production', label: '音響・ミキシング表現', level: 'expert', screen: 'basic' },
  { path: 'global.form', label: '構成・編曲の理論項目', level: 'expert', screen: 'basic' },
  { path: 'global.vocal.techniques', label: '歌唱技法', level: 'expert', screen: 'basic' },
];

export const SECTION_FIELDS: { key: string; label: string; level: UiMode }[] = [
  { key: 'bpm', label: 'BPM', level: 'detail' },
  { key: 'tempoFeel', label: 'テンポ感', level: 'detail' },
  { key: 'emotions', label: '感情・印象', level: 'detail' },
  { key: 'dynamics', label: '強弱', level: 'detail' },
  { key: 'vocal', label: '歌声・合唱', level: 'detail' },
  { key: 'ensemble', label: '独奏・小編成・合奏', level: 'detail' },
  { key: 'meter', label: '拍子', level: 'expert' },
  { key: 'key', label: '調性・旋法', level: 'expert' },
  { key: 'chords', label: 'コード進行', level: 'expert' },
  { key: 'techniques', label: '演奏技法', level: 'expert' },
  { key: 'production', label: '音響表現', level: 'expert' },
  { key: 'free', label: '自由設定', level: 'detail' },
];

export function getPath(p: Project, path: string): Field<unknown> | undefined {
  const parts = path.split('.');
  let cur: any = p;
  for (const k of parts) cur = cur?.[k];
  return cur;
}
function setPath(p: Project, path: string, f: Field<unknown>) {
  const parts = path.split('.');
  let cur: any = p;
  for (const k of parts.slice(0, -1)) cur = cur[k];
  cur[parts[parts.length - 1]] = f;
}

export interface HiddenActive {
  id: string;
  label: string;
  level: UiMode;
  where: string;
  off: boolean;
  disable: (p: Project) => void;
  enable: (p: Project) => void;
  reset: (p: Project) => void;
}

const activeOrOff = (f?: Field<unknown>) => !!f && f.m === 'set' && f.v !== undefined && !(Array.isArray(f.v) && !f.v.length) && f.v !== '';

/** 現在のモードでは表示されないが値が入っている上位設定の一覧 */
export function hiddenActive(p: Project, mode: UiMode): HiddenActive[] {
  const out: HiddenActive[] = [];
  for (const d of GLOBAL_FIELDS) {
    if (atLeast(mode, d.level)) continue;
    const f = getPath(p, d.path);
    if (!activeOrOff(f)) continue;
    out.push({
      id: d.path,
      label: d.label,
      level: d.level,
      where: '全体設定',
      off: !!f!.off,
      disable: (q) => ((getPath(q, d.path) as Field<unknown>).off = true),
      enable: (q) => delete (getPath(q, d.path) as Field<unknown>).off,
      reset: (q) => setPath(q, d.path, F.auto()),
    });
  }
  for (const s of p.sections) {
    for (const d of SECTION_FIELDS) {
      if (atLeast(mode, d.level)) continue;
      const f = (s.s as any)[d.key] as Field<unknown>;
      if (!activeOrOff(f)) continue;
      out.push({
        id: `${s.id}.${d.key}`,
        label: d.label,
        level: d.level,
        where: `区間「${s.name}」`,
        off: !!f.off,
        disable: (q) => (((q.sections.find((x) => x.id === s.id)!.s as any)[d.key] as Field<unknown>).off = true),
        enable: (q) => delete ((q.sections.find((x) => x.id === s.id)!.s as any)[d.key] as Field<unknown>).off,
        reset: (q) => ((q.sections.find((x) => x.id === s.id)!.s as any)[d.key] = d.key === 'ensemble' ? F.auto() : F.inherit()),
      });
    }
    if (!atLeast(mode, 'expert') && s.length.mode !== 'auto') {
      out.push({
        id: `${s.id}.length`,
        label: '区間の長さ（秒・小節・割合）',
        level: 'expert',
        where: `区間「${s.name}」`,
        off: false,
        disable: (q) => (q.sections.find((x) => x.id === s.id)!.length = { mode: 'auto' }),
        enable: () => {},
        reset: (q) => (q.sections.find((x) => x.id === s.id)!.length = { mode: 'auto' }),
      });
    }
    if (!atLeast(mode, 'detail') && s.transition.m === 'set' && s.transition.v && s.transition.v !== 'auto') {
      out.push({
        id: `${s.id}.transition`,
        label: '区間の接続方法',
        level: 'detail',
        where: `区間「${s.name}」→次`,
        off: !!s.transition.off,
        disable: (q) => (q.sections.find((x) => x.id === s.id)!.transition.off = true),
        enable: (q) => delete q.sections.find((x) => x.id === s.id)!.transition.off,
        reset: (q) => (q.sections.find((x) => x.id === s.id)!.transition = F.auto()),
      });
    }
  }
  if (!atLeast(mode, 'expert')) {
    const withSettings = p.tracks.filter((t) => Object.values(t.settings).some((v) => v && (!Array.isArray(v) || v.length)));
    if (withSettings.length)
      out.push({
        id: 'tracks.settings',
        label: `楽器ごとの演奏技法・音域など（${withSettings.length}トラック）`,
        level: 'expert',
        where: '楽器構成',
        off: false,
        disable: () => {},
        enable: () => {},
        reset: (q) => q.tracks.forEach((t) => (t.settings = {})),
      });
    const cellSettings = Object.values(p.cells).filter((c) => c.settings).length;
    if (cellSettings)
      out.push({
        id: 'cells.settings',
        label: `区間ごとの楽器詳細設定（${cellSettings}マス）`,
        level: 'expert',
        where: '楽器構成',
        off: false,
        disable: () => {},
        enable: () => {},
        reset: (q) => Object.values(q.cells).forEach((c) => delete c.settings),
      });
  }
  if (!atLeast(mode, 'detail')) {
    const roleOverrides = Object.values(p.cells).filter((c) => c.role).length;
    if (roleOverrides)
      out.push({
        id: 'cells.role',
        label: `区間ごとの役割変更・主旋律の受け渡し（${roleOverrides}マス）`,
        level: 'detail',
        where: '楽器構成',
        off: false,
        disable: () => {},
        enable: () => {},
        reset: (q) => Object.values(q.cells).forEach((c) => delete c.role),
      });
  }
  return out;
}

export const fieldIsActive = isSet;
