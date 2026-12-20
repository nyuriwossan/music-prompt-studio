// ランダム生成。固定（ロック）した項目は変更しない。現在のモードで表示される項目のみ対象。
import type { KB, KBItem } from '../data/kb';
import { refFromItem, itemVisibleInMode, SCENE_WLD } from '../data/kb';
import type { Project, UiMode, Ref } from '../model/types';
import { F, isAuto } from '../model/defaults';
import { atLeast } from '../model/modes';
import { PURPOSES, TEMPO_FEELS, METERS, MODES, TONICS, VOCAL_TYPES, LOOP_TYPES, ENDING_TYPES, INTRO_TYPES, TEMPLATES, DURATION_PRESETS, TRANSITIONS } from '../data/vocab';
import { addTrack, applyTemplate, removeTrack, roleFromKB } from '../model/ops';
import { recommend, applyProposal, presetProposal } from './recommend';

export type Rng = () => number;
export const pick = <T>(rng: Rng, xs: T[]): T => xs[Math.floor(rng() * xs.length)];
export function pickN<T>(rng: Rng, xs: T[], n: number): T[] {
  const a = [...xs];
  const out: T[] = [];
  while (a.length && out.length < n) out.push(a.splice(Math.floor(rng() * a.length), 1)[0]);
  return out;
}
export function seeded(seed: number): Rng {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export interface RandomField {
  path: string;
  label: string;
  level: UiMode;
  apply: (kb: KB, p: Project, rng: Rng, mode: UiMode) => void;
}

const pool = (kb: KB, type: string, mode: UiMode, filter?: (i: KBItem) => boolean) => (kb.byType[type] || []).filter((i) => itemVisibleInMode(i, mode) && (!filter || filter(i)));
const refs = (items: KBItem[]): Ref[] => items.map(refFromItem);

export const RANDOM_FIELDS: RandomField[] = [
  { path: 'global.purpose', label: '用途', level: 'easy', apply: (kb, p, r) => (p.global.purpose = F.set([{ id: undefined, text: pick(r, PURPOSES).ja }])) },
  { path: 'global.emotions', label: '感情・印象', level: 'easy', apply: (kb, p, r, m) => (p.global.emotions = F.set(refs(pickN(r, pool(kb, 'emotion', m), 1 + Math.floor(r() * 2))))) },
  { path: 'global.scene', label: '情景', level: 'easy', apply: (kb, p, r, m) => (p.global.scene = F.set(refs(pickN(r, pool(kb, 'world', m, (i) => SCENE_WLD.includes(i.id)), 1)))) },
  { path: 'global.world', label: '世界観', level: 'easy', apply: (kb, p, r, m) => (p.global.world = F.set(refs(pickN(r, pool(kb, 'world', m, (i) => !SCENE_WLD.includes(i.id)), 1)))) },
  { path: 'global.usage', label: '使用場面', level: 'easy', apply: (kb, p, r, m) => (p.global.usage = F.set(refs(pickN(r, pool(kb, 'scene', m), 1)))) },
  { path: 'global.character', label: 'キャラクター', level: 'easy', apply: (kb, p, r, m) => (p.global.character = r() < 0.5 ? F.auto() : F.set(refs(pickN(r, pool(kb, 'character', m), 1)))) },
  { path: 'global.genres', label: 'ジャンル', level: 'easy', apply: (kb, p, r, m) => (p.global.genres = F.set(refs(pickN(r, pool(kb, 'genre', m), 1 + (r() < 0.3 ? 1 : 0))))) },
  { path: 'global.tempoFeel', label: 'テンポ感', level: 'easy', apply: (kb, p, r) => {
    const t = pick(r, TEMPO_FEELS);
    p.global.tempoFeel = F.set(t.id);
    if (!p.locks['global.bpm'] && p.global.bpm.m === 'set') p.global.bpm = F.set(Math.round(t.range[0] + r() * (t.range[1] - t.range[0])));
  } },
  { path: 'global.bpm', label: 'BPM', level: 'detail', apply: (kb, p, r) => {
    const t = TEMPO_FEELS.find((x) => x.id === (p.global.tempoFeel.v || 'medium')) || TEMPO_FEELS[2];
    p.global.bpm = F.set(Math.round(t.range[0] + r() * (t.range[1] - t.range[0])));
  } },
  { path: 'global.meter', label: '拍子', level: 'expert', apply: (kb, p, r) => (p.global.meter = F.set(r() < 0.6 ? '4/4' : pick(r, METERS.filter((x) => x.id !== 'free')).id)) },
  { path: 'global.key', label: '調性・旋法', level: 'expert', apply: (kb, p, r) => (p.global.key = F.set({ tonic: pick(r, TONICS), mode: pick(r, MODES.slice(0, 9)).id })) },
  { path: 'global.vocal.type', label: '歌声', level: 'easy', apply: (kb, p, r) => (p.global.vocal.type = F.set(r() < 0.5 ? 'instrumental' : pick(r, VOCAL_TYPES).id)) },
  { path: 'global.duration', label: '楽曲の長さ', level: 'easy', apply: (kb, p, r) => (p.global.duration = F.set(pick(r, DURATION_PRESETS))) },
  { path: 'global.loop.type', label: 'ループ', level: 'easy', apply: (kb, p, r) => (p.global.loop.type = F.set(r() < 0.5 ? 'none' : pick(r, LOOP_TYPES.filter((x) => x.id !== 'range')).id)) },
  { path: 'global.intro', label: 'イントロ', level: 'easy', apply: (kb, p, r) => (p.global.intro = F.set(pick(r, INTRO_TYPES.filter((x) => x.id !== 'custom')).id)) },
  { path: 'global.ending', label: '終わり方', level: 'easy', apply: (kb, p, r) => {
    const loop = p.global.loop.type.v;
    const ok = ENDING_TYPES.filter((e) => (loop && loop !== 'none' ? ['no_cadence', 'to_start', 'natural'].includes(e.id) : e.id !== 'to_start'));
    p.global.ending = F.set(pick(r, ok).id);
  } },
];

export function randomInstruments(kb: KB, p: Project, rng: Rng, mode: UiMode) {
  if (p.locks['tracks']) return;
  for (const t of [...p.tracks]) removeTrack(p, t.id);
  const ins = pool(kb, 'instrument', mode);
  const n = 3 + Math.floor(rng() * 3);
  const chosen = pickN(rng, ins, n);
  let hasLead = false;
  for (const it of chosen) {
    let role = roleFromKB(it.roles);
    if (role === 'lead' && hasLead) role = 'counter';
    if (role === 'lead') hasLead = true;
    addTrack(p, refFromItem(it), role);
  }
  if (!hasLead && p.tracks.length) p.tracks[0].role = 'lead';
}

export function randomStructure(p: Project, rng: Rng, mode: UiMode) {
  if (p.locks['structure']) return;
  const t = pick(rng, TEMPLATES.filter((x) => x.id !== 'free'));
  applyTemplate(p, t.id);
  for (const s of p.sections) {
    s.s.energy = F.set(Math.max(1, Math.min(5, (s.s.energy.v || 3) + Math.round(rng() * 2 - 1))));
    if (atLeast(mode, 'detail')) s.transition = rng() < 0.5 ? F.auto() : F.set(pick(rng, TRANSITIONS.slice(1)).id);
  }
  // 区間ごとに楽器の出入りを少し付ける
  for (const tr of p.tracks) for (const s of p.sections) if (tr.role !== 'lead' && rng() < 0.25) p.cells[`${tr.id}|${s.id}`] = { state: 'rest' };
}

export type RandomScope = 'all' | 'keep' | 'instruments' | 'structure' | 'preset' | { field: string };

export function randomize(kb: KB, p: Project, scope: RandomScope, mode: UiMode, rng: Rng = Math.random): string[] {
  const changed: string[] = [];
  const fields = RANDOM_FIELDS.filter((f) => atLeast(mode, f.level) && !p.locks[f.path]);
  const get = (path: string) => path.split('.').reduce((o: any, k) => o?.[k], p);
  if (typeof scope === 'object') {
    const f = RANDOM_FIELDS.find((x) => x.path === scope.field);
    if (f && !p.locks[f.path]) (f.apply(kb, p, rng, mode), changed.push(f.label));
    return changed;
  }
  if (scope === 'all' || scope === 'keep') {
    for (const f of fields) {
      if (scope === 'keep' && !isAuto(get(f.path))) continue;
      f.apply(kb, p, rng, mode);
      changed.push(f.label);
    }
    if (scope === 'all' || p.tracks.length === 0) {
      if (!p.locks['tracks']) (randomInstruments(kb, p, rng, mode), changed.push('楽器編成'));
    }
    if (scope === 'all' || (p.sections.length === 1 && p.global.structureTemplate === 'single')) {
      if (!p.locks['structure']) (randomStructure(p, rng, mode), changed.push('楽曲構成'));
    }
    return changed;
  }
  if (scope === 'instruments') {
    randomInstruments(kb, p, rng, mode);
    return ['楽器編成'];
  }
  if (scope === 'structure') {
    randomStructure(p, rng, mode);
    return ['楽曲構成'];
  }
  if (scope === 'preset') {
    const rec = recommend(kb, p, 6).proposals;
    const presetPool = rec.length ? rec : [];
    let pr = presetPool.length ? pick(rng, presetPool) : null;
    if (!pr) pr = presetProposal(kb, pick(rng, kb.presets), 1, ['プリセット全体からランダムに選択']);
    applyProposal(p, pr, { addInstruments: !p.locks['tracks'] && p.tracks.length === 0 });
    return [`おすすめ「${pr.title}」`];
  }
  return changed;
}
