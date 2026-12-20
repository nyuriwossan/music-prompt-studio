// 楽曲設計データの操作（下書きを直接変更する。ストアが複製してから呼ぶ）。
// 楽器構成エディターと楽曲構成エディターは同じ project.tracks / sections / cells を操作するため常に同期する。
import type { Project, Cell, Role, Ref, Section, Track, SectionSettings, Field } from './types';
import { cellKey, newSection, newTrack, sectionsFromTemplate, uid, F, defaultSectionSettings } from './defaults';
import { TEMPLATES } from '../data/vocab';

export function getCell(p: Project, trackId: string, sectionId: string): Cell {
  return p.cells[cellKey(trackId, sectionId)] || { state: 'play' };
}
export function setCell(p: Project, trackId: string, sectionId: string, patch: Partial<Cell>) {
  const k = cellKey(trackId, sectionId);
  const cur = p.cells[k] || { state: 'play' };
  const next: Cell = { ...cur, ...patch };
  if (next.role === undefined) delete next.role;
  if (next.settings && Object.values(next.settings).every((v) => v === undefined || v === '' || (Array.isArray(v) && !v.length))) delete next.settings;
  if (next.state === 'play' && !next.role && !next.settings) delete p.cells[k];
  else p.cells[k] = next;
}
export function toggleCell(p: Project, trackId: string, sectionId: string) {
  const c = getCell(p, trackId, sectionId);
  setCell(p, trackId, sectionId, { state: c.state === 'play' ? 'rest' : 'play' });
}
export function effectiveRole(p: Project, track: Track, sectionId: string): Role {
  return getCell(p, track.id, sectionId).role || track.role;
}
export function isPlaying(p: Project, trackId: string, sectionId: string) {
  return getCell(p, trackId, sectionId).state === 'play';
}
export function playingTracks(p: Project, sectionId: string) {
  return p.tracks.filter((t) => isPlaying(p, t.id, sectionId));
}
export function sectionLeads(p: Project, sectionId: string) {
  return p.tracks.filter((t) => isPlaying(p, t.id, sectionId) && effectiveRole(p, t, sectionId) === 'lead');
}

const ROLE_MAP: [RegExp, Role][] = [
  [/主旋律|旋律\+伴奏|全役割|^旋律$/, 'lead'],
  [/対旋律/, 'counter'],
  [/伴奏|和声|内声/, 'harmony'],
  [/低音/, 'bass'],
  [/リズム/, 'rhythm'],
  [/背景|装飾|複層/, 'pad'],
];
export function roleFromKB(roles?: string[]): Role {
  for (const r of roles || []) for (const [re, role] of ROLE_MAP) if (re.test(r)) return role;
  return 'harmony';
}

// ---------- トラック ----------
export function addTrack(p: Project, instrument: Ref, role: Role, index?: number): Track {
  const t = newTrack(instrument, role);
  if (index === undefined) p.tracks.push(t);
  else p.tracks.splice(index, 0, t);
  return t;
}
export function removeTrack(p: Project, trackId: string) {
  p.tracks = p.tracks.filter((t) => t.id !== trackId);
  for (const k of Object.keys(p.cells)) if (k.startsWith(trackId + '|')) delete p.cells[k];
  for (const s of p.sections) if (s.soloBackup) delete s.soloBackup[trackId];
}
export function duplicateTrack(p: Project, trackId: string): Track | null {
  const i = p.tracks.findIndex((t) => t.id === trackId);
  if (i < 0) return null;
  const src = p.tracks[i];
  const t: Track = { ...structuredClone(src), id: uid('trk') };
  p.tracks.splice(i + 1, 0, t);
  for (const s of p.sections) {
    const c = p.cells[cellKey(src.id, s.id)];
    if (c) p.cells[cellKey(t.id, s.id)] = structuredClone(c);
  }
  return t;
}
export function moveTrack(p: Project, trackId: string, delta: number) {
  const i = p.tracks.findIndex((t) => t.id === trackId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= p.tracks.length) return;
  const [t] = p.tracks.splice(i, 1);
  p.tracks.splice(j, 0, t);
}
export function setTrackAll(p: Project, trackId: string, state: 'play' | 'rest') {
  for (const s of p.sections) setCell(p, trackId, s.id, { state });
}
export function setSectionAll(p: Project, sectionId: string, state: 'play' | 'rest') {
  for (const t of p.tracks) setCell(p, t.id, sectionId, { state });
}
export function instrumentTracks(p: Project, insId: string) {
  return p.tracks.filter((t) => t.instrument.id === insId);
}

// ---------- 区間 ----------
export function addSection(p: Project, name?: string, index?: number): Section {
  const s = newSection(name || `区間${p.sections.length + 1}`, 3);
  if (index === undefined) p.sections.push(s);
  else p.sections.splice(index, 0, s);
  return s;
}
export function removeSection(p: Project, sectionId: string): boolean {
  if (p.sections.length <= 1) return false;
  p.sections = p.sections.filter((s) => s.id !== sectionId);
  for (const k of Object.keys(p.cells)) if (k.endsWith('|' + sectionId)) delete p.cells[k];
  const L = p.global.loop;
  if (L.start === sectionId) L.start = p.sections[0]?.id;
  if (L.end === sectionId) L.end = p.sections[p.sections.length - 1]?.id;
  return true;
}
export function duplicateSection(p: Project, sectionId: string): Section | null {
  const i = p.sections.findIndex((s) => s.id === sectionId);
  if (i < 0) return null;
  const src = p.sections[i];
  const s: Section = { ...structuredClone(src), id: uid('sec'), name: src.name + '（複製）' };
  delete s.soloBackup;
  p.sections.splice(i + 1, 0, s);
  for (const t of p.tracks) {
    const c = p.cells[cellKey(t.id, src.id)];
    if (c) p.cells[cellKey(t.id, s.id)] = structuredClone(c);
  }
  return s;
}
export function moveSection(p: Project, sectionId: string, delta: number) {
  const i = p.sections.findIndex((s) => s.id === sectionId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= p.sections.length) return;
  const [s] = p.sections.splice(i, 1);
  p.sections.splice(j, 0, s);
}
export function renameSection(p: Project, sectionId: string, name: string) {
  const s = p.sections.find((x) => x.id === sectionId);
  if (s) s.name = name;
}
export function applyTemplate(p: Project, templateId: string) {
  const old = p.sections;
  const next = sectionsFromTemplate(templateId);
  // 同じ位置の区間の演奏状態は可能な範囲で引き継ぐ
  for (let i = 0; i < next.length; i++) {
    const o = old[Math.min(i, old.length - 1)];
    for (const t of p.tracks) {
      const c = p.cells[cellKey(t.id, o.id)];
      if (c) p.cells[cellKey(t.id, next[i].id)] = structuredClone(c);
    }
  }
  for (const o of old) for (const k of Object.keys(p.cells)) if (k.endsWith('|' + o.id)) delete p.cells[k];
  p.sections = next;
  p.global.structureTemplate = templateId;
  const L = p.global.loop;
  L.start = templateId === 'loop' ? next[1]?.id : next[0].id;
  L.end = next[next.length - 1].id;
}
export function copyFromPrevious(p: Project, sectionId: string) {
  const i = p.sections.findIndex((s) => s.id === sectionId);
  if (i <= 0) return false;
  const prev = p.sections[i - 1];
  const cur = p.sections[i];
  cur.s = structuredClone(prev.s);
  cur.length = structuredClone(prev.length);
  for (const t of p.tracks) {
    const c = p.cells[cellKey(t.id, prev.id)];
    if (c) p.cells[cellKey(t.id, cur.id)] = structuredClone(c);
    else delete p.cells[cellKey(t.id, cur.id)];
  }
  return true;
}
export function setSectionField<K extends keyof SectionSettings>(p: Project, sectionId: string, key: K, f: SectionSettings[K]) {
  const s = p.sections.find((x) => x.id === sectionId);
  if (s) s.s[key] = f;
}
export function clearOverride(p: Project, sectionId: string, key: keyof SectionSettings) {
  const s = p.sections.find((x) => x.id === sectionId);
  if (!s) return;
  const d = defaultSectionSettings();
  (s.s as any)[key] = key === 'energy' || key === 'ensemble' ? (d as any)[key] : F.inherit();
}

// ---------- 独奏・合奏・主旋律の受け渡し ----------
function backup(p: Project, s: Section) {
  if (s.soloBackup) return;
  s.soloBackup = {};
  for (const t of p.tracks) s.soloBackup[t.id] = p.cells[cellKey(t.id, s.id)] ? structuredClone(p.cells[cellKey(t.id, s.id)]) : null;
}
export function setSolo(p: Project, sectionId: string, trackId: string) {
  const s = p.sections.find((x) => x.id === sectionId);
  if (!s) return;
  backup(p, s);
  for (const t of p.tracks) setCell(p, t.id, sectionId, { state: t.id === trackId ? 'play' : 'rest' });
  setCell(p, trackId, sectionId, { role: 'lead' });
  s.s.ensemble = F.set('solo');
}
export function setTutti(p: Project, sectionId: string) {
  const s = p.sections.find((x) => x.id === sectionId);
  if (!s) return;
  backup(p, s);
  for (const t of p.tracks) setCell(p, t.id, sectionId, { state: 'play' });
  s.s.ensemble = F.set('tutti');
}
export function canRestore(s: Section) {
  return !!s.soloBackup;
}
export function restoreBackup(p: Project, sectionId: string) {
  const s = p.sections.find((x) => x.id === sectionId);
  if (!s || !s.soloBackup) return;
  for (const t of p.tracks) {
    const k = cellKey(t.id, s.id);
    const b = s.soloBackup[t.id];
    if (b === undefined) continue; // バックアップ後に追加されたトラックは触らない
    if (b === null) delete p.cells[k];
    else p.cells[k] = structuredClone(b);
  }
  delete s.soloBackup;
  s.s.ensemble = F.auto();
}
export function handoffLead(p: Project, sectionId: string, trackId: string, others: 'rest' | 'counter' | 'keep' = 'rest') {
  for (const t of p.tracks) {
    if (t.id === trackId) continue;
    if (isPlaying(p, t.id, sectionId) && effectiveRole(p, t, sectionId) === 'lead') {
      if (others === 'rest') setCell(p, t.id, sectionId, { state: 'rest' });
      else if (others === 'counter') setCell(p, t.id, sectionId, { role: 'counter' });
    }
  }
  const tr = p.tracks.find((t) => t.id === trackId);
  setCell(p, trackId, sectionId, { state: 'play', role: tr && tr.role === 'lead' ? undefined : 'lead' });
}

export function templateLabel(id: string) {
  return TEMPLATES.find((t) => t.id === id)?.ja || id;
}

/** 区間設定の実効値（継承を解決） */
export function resolveSectionField<T>(sec: Section, key: keyof Section['s'], global: Field<T> | undefined): Field<T> | undefined {
  const f = sec.s[key] as unknown as Field<T>;
  if (!f || f.m === 'inherit') return global;
  return f;
}
