// 機能理解用の編集可能なサンプル（オリジナルの音楽設計例。既存楽曲の模倣ではない）
import type { KB } from '../data/kb';
import { refFromItem } from '../data/kb';
import type { Project, Ref } from './types';
import { createProject, F } from './defaults';
import { addTrack, applyTemplate, setCell, setSolo, handoffLead, addSection, renameSection } from './ops';
import { presetProposal, applyProposal } from '../engine/recommend';

const R = (kb: KB, id: string): Ref => {
  const it = kb.byId.get(id);
  if (!it) throw new Error(`sample ref missing ${id}`);
  return refFromItem(it);
};

export function sampleA(kb: KB): Project {
  const p = createProject('サンプルA：月夜のケルト風BGM');
  const g = p.global;
  g.title = 'Moonlit Glen';
  g.purpose = F.set([{ text: 'ゲームのBGM' }]);
  g.emotions = F.set([R(kb, 'EMO-009'), R(kb, 'EMO-010')]);
  g.scene = F.set([R(kb, 'WLD-004')]);
  g.genres = F.set([R(kb, 'GEN-024')]);
  g.tempoFeel = F.set('slow');
  g.bpm = F.set(80);
  g.meter = F.set('6/8');
  g.key = F.set({ tonic: 'D', mode: 'dorian' });
  g.vocal.type = F.set('instrumental');
  g.duration = F.set(150);
  g.loop.type = F.set('none');
  g.intro = F.set('short');
  g.ending = F.set('lingering');
  g.exclusions = [{ text: 'エレキギター', id: 'INS-009', en: 'electric guitar' }];
  applyTemplate(p, 'arc');
  const [intro, a, b, end] = p.sections;
  renameSection(p, a.id, '前半');
  renameSection(p, b.id, '後半');
  const harp = addTrack(p, R(kb, 'INS-006'), 'harmony');
  const whistle = addTrack(p, R(kb, 'INS-054'), 'lead');
  const violin = addTrack(p, R(kb, 'INS-001'), 'lead');
  const cello = addTrack(p, R(kb, 'INS-003'), 'bass');
  const drum = addTrack(p, R(kb, 'INS-078'), 'rhythm');
  setSolo(p, intro.id, harp.id);
  delete intro.soloBackup;
  for (const t of [violin, cello, drum]) setCell(p, t.id, a.id, { state: 'rest' });
  handoffLead(p, b.id, violin.id, 'rest');
  setSolo(p, end.id, harp.id);
  delete end.soloBackup;
  a.s.energy = F.set(3);
  b.s.energy = F.set(4);
  b.s.bpm = F.set(96);
  b.s.tempoFeel = F.set('medium');
  a.transition = F.set('accel');
  b.transition = F.set('rit');
  intro.transition = F.set('handoff');
  b.s.dynamics = F.set('f');
  harp.settings = { technique: [R(kb, 'TEC-029')] };
  return p;
}

export function sampleB(kb: KB): Project {
  const p = createProject('サンプルB：壮大なRPG戦闘曲');
  const g = p.global;
  g.title = 'Clash of the Iron Crown';
  g.purpose = F.set([{ text: 'ゲームのBGM' }]);
  g.emotions = F.set([R(kb, 'EMO-014'), R(kb, 'EMO-017')]);
  g.usage = F.set([R(kb, 'SCN-021')]);
  g.genres = F.set([R(kb, 'GEN-070')]);
  g.ensembleRefs = F.set([R(kb, 'ENS-018')]);
  g.tempoFeel = F.set('fast');
  g.bpm = F.set(150);
  g.meter = F.set('4/4');
  g.key = F.set({ tonic: 'C', mode: 'minor' });
  g.vocal.type = F.set('wordless_choir');
  g.duration = F.set(120);
  g.intro = F.set('short');
  g.ending = F.set('to_start');
  g.form = F.set([R(kb, 'E-07'), R(kb, 'D-11')]);
  applyTemplate(p, 'arc');
  const [intro, theme, dev, climax] = p.sections;
  renameSection(p, intro.id, '緊張の導入');
  renameSection(p, theme.id, '疾走する主題');
  renameSection(p, dev.id, '展開（楽器を減らす）');
  renameSection(p, climax.id, '全合奏の最高潮');
  const loopBack = addSection(p, 'ループ戻り');
  g.loop = { type: F.set('range'), start: theme.id, end: loopBack.id };
  const horn = addTrack(p, R(kb, 'INS-062'), 'lead');
  const tpt = addTrack(p, R(kb, 'INS-060'), 'counter');
  const vln = addTrack(p, R(kb, 'INS-001'), 'harmony');
  const vc = addTrack(p, R(kb, 'INS-003'), 'harmony');
  const cb = addTrack(p, R(kb, 'INS-004'), 'bass');
  const timp = addTrack(p, R(kb, 'INS-066'), 'rhythm');
  const taiko = addTrack(p, R(kb, 'INS-072'), 'rhythm');
  const choir = addTrack(p, R(kb, 'INS-096'), 'pad');
  vln.settings = { technique: [R(kb, 'TEC-009')], density: 'dense' };
  // 導入：低弦とティンパニで緊張
  for (const t of [horn, tpt, vln, taiko, choir]) setCell(p, t.id, intro.id, { state: 'rest' });
  setCell(p, vc.id, intro.id, { role: 'lead' });
  intro.s.energy = F.set(2);
  intro.s.emotions = F.set([R(kb, 'EMO-017')]);
  intro.s.dynamics = F.set('cresc');
  intro.transition = F.set('cresc');
  // 主題：合唱なし
  setCell(p, choir.id, theme.id, { state: 'rest' });
  theme.s.energy = F.set(4);
  // 展開：一時的に削減（金管・太鼓・合唱を休止、ヴァイオリンが主旋律）
  for (const t of [horn, tpt, taiko, choir]) setCell(p, t.id, dev.id, { state: 'rest' });
  setCell(p, vln.id, dev.id, { role: 'lead' });
  dev.s.energy = F.set(3);
  dev.s.ensemble = F.set('small');
  dev.transition = F.set('add');
  // 最高潮：全合奏＋合唱
  climax.s.ensemble = F.set('tutti');
  climax.s.vocal = F.set('choir');
  climax.s.energy = F.set(5);
  // ループ戻り
  setCell(p, choir.id, loopBack.id, { state: 'rest' });
  loopBack.s.energy = F.set(3);
  loopBack.transition = F.set('auto');
  climax.transition = F.set('smooth');
  return p;
}

export function sampleC(kb: KB): Project {
  const p = createProject('サンプルC：静かなキャラクターテーマ');
  const g = p.global;
  g.title = 'Letters by the Window';
  g.purpose = F.set([{ text: 'キャラクター・作品のテーマ曲' }]);
  g.emotions = F.set([R(kb, 'EMO-003'), R(kb, 'EMO-028')]);
  g.usage = F.set([R(kb, 'SCN-003')]);
  g.character = F.set([R(kb, 'CHR-004')]);
  g.genres = F.set([R(kb, 'GEN-069')]);
  g.tempoFeel = F.set('slow');
  g.bpm = F.set(66);
  g.vocal.type = F.set('instrumental');
  g.duration = F.set(120);
  g.loop.type = F.set('none');
  g.ending = F.set('lingering');
  g.production = F.set([R(kb, 'G-03')]);
  applyTemplate(p, 'aba');
  const [a, b, a2] = p.sections;
  renameSection(p, a.id, '独奏（ピアノ）');
  renameSection(p, b.id, '主題（チェロへ受け渡し）');
  renameSection(p, a2.id, '再現（二重奏）');
  const end = addSection(p, '終結（余韻）');
  const piano = addTrack(p, R(kb, 'INS-083'), 'lead');
  const cello = addTrack(p, R(kb, 'INS-003'), 'counter');
  setSolo(p, a.id, piano.id);
  delete a.soloBackup;
  a.s.energy = F.set(1);
  handoffLead(p, b.id, cello.id, 'keep');
  setCell(p, piano.id, b.id, { role: 'harmony' });
  b.s.energy = F.set(3);
  a2.s.energy = F.set(4);
  a2.s.dynamics = F.set('mf');
  setSolo(p, end.id, piano.id);
  delete end.soloBackup;
  end.s.energy = F.set(1);
  end.s.tempoFeel = F.set('very_slow');
  a.transition = F.set('handoff');
  b.transition = F.set('reprise');
  a2.transition = F.set('dim');
  piano.settings = { technique: [R(kb, 'TEC-001')] };
  return p;
}

export function projectFromPreset(kb: KB, presetId: string): Project {
  const pre = kb.byId.get(presetId);
  if (!pre) throw new Error('preset not found');
  const p = createProject(`プリセット：${pre.name_ja}`);
  const pr = presetProposal(kb, pre);
  applyProposal(p, pr, { addInstruments: true });
  if (/声なし/.test(pre.definition || '') && !/囁き/.test(pre.definition || '')) p.global.vocal.type = F.set('instrumental');
  return p;
}

export const SAMPLES = [
  { id: 'A', title: '月夜のケルト風BGM', make: sampleA, desc: 'ハープ独奏→ティンホイッスル→ヴァイオリンへ主旋律を受け渡し、後半で低音と打楽器が加わる' },
  { id: 'B', title: '壮大なRPG戦闘曲', make: sampleB, desc: '緊張の導入、疾走する主題、一時的な楽器の削減、全合奏の最高潮。ループ範囲つき' },
  { id: 'C', title: '静かなキャラクターテーマ', make: sampleC, desc: 'ピアノとチェロ。主旋律の受け渡し、独奏区間、余韻のある終結' },
];
