// プロンプト変換エンジン。共通楽曲設計データ → 中間要素（優先度 P0〜P3 付き）→ サービス別出力。
// 変換ルール・優先度・テンプレートは service_specs_and_conversion.json（DR-04、設計・未検証）に従う。
// 生成AIの指示追随性は未検証。英語が日本語より必ず優れているとは扱わない。
import type { KB } from '../data/kb';
import { enName, jaName } from '../data/kb';
import type { Project, Ref, Field, Section, Track, Role } from '../model/types';
import { isSet, isNone } from '../model/defaults';
import {
  ROLES, TEMPO_FEELS, METERS, MODES, VOCAL_TYPES, VOICE_QUALITIES, VOICE_RANGES, VOCAL_ENSEMBLES, LYRIC_LANGS,
  PURPOSES, TRANSITIONS, LOOP_TYPES, INTRO_TYPES, ENDING_TYPES, ENERGY_EN, ENERGY_LABELS, ENSEMBLE_SIZES, DYNAMICS,
  DENSITIES, RANGES, TEMPLATES, roleOpt, tempoFeelFromBpm,
} from '../data/vocab';
import { effectiveRole, getCell, isPlaying, playingTracks } from '../model/ops';
import { computeTime, fmt } from '../model/time';

export type Pri = 0 | 1 | 2 | 3;
export const PROPER_NOUN_RE = /(in the style of|style of|sounds like|みたいな曲|っぽい曲|風の曲|のような曲|の曲みたい|feat\.)/i;
export interface El {
  key: string; // 重複除去用
  cat: string;
  pri: Pri;
  en: string;
  ja: string;
  freeJa?: boolean; // 自由入力で英訳がない
}
export interface SectionDesc {
  id: string;
  name: string;
  tag: string;
  energy: number | null;
  sec: number | null;
  en: string;
  ja: string;
  enShort: string;
  lyrics: string;
  vocalOn: boolean;
  transitionEn: string;
  transitionJa: string;
}
export interface Design {
  els: El[];
  sections: SectionDesc[];
  title: string;
  vocalType: string | null;
  instrumental: boolean;
  exclusions: { en: string; ja: string }[];
  lyrics: string;
  duration: number | null;
  loop: string | null;
  notes: string[];
}

const opt = <T extends { id: string }>(list: T[], id?: string) => list.find((x) => x.id === id);
const refsOf = (f: Field<Ref[]> | undefined): Ref[] => (isSet(f) ? f.v : []);
const enOf = (kb: KB, r: Ref): { en: string; free: boolean } => {
  if (r.en) return { en: r.en, free: false };
  if (r.id) {
    const it = kb.byId.get(r.id);
    if (it) return { en: enName(it), free: false };
  }
  return { en: r.text, free: true };
};
const PROPER = /^(Dorian|Lydian|Phrygian|Mixolydian|Aeolian|Locrian|Japanese|Celtic|French|English|Hammond|Rhodes|Rhodes-style|Ryukyu|Byzantine|Tuvan|Persian|Turkish|Chinese|Hardanger|Great|Highland|Irish|Scottish|Andean|Arabic|Indian|African|Balkan|Brazilian|Latin|J-POP|K-POP|R&B|EDM|BPM|FM|SATB|Gregorian|Baroque|Renaissance)$/;
const lower = (s: string) => s.split(' ').map((w) => (PROPER.test(w) || /^[A-Z0-9&-]{2,}$/.test(w) ? w : w.toLowerCase())).join(' ');

export function sectionTag(s: Section, idx: number, total: number, templateId: string): string {
  if (s.tag) return s.tag;
  const t = TEMPLATES.find((x) => x.id === templateId);
  const fromT = t?.sections.find((x) => x.name === s.name);
  if (fromT) return fromT.tag;
  const n = s.name;
  if (/イントロ|導入|序/.test(n)) return 'Intro';
  if (/アウトロ|終結|エンディング|結/.test(n)) return 'Outro';
  if (/サビ|最高潮|クライマックス/.test(n)) return 'Chorus';
  if (/Bメロ|ビルド/.test(n)) return 'Pre-Chorus';
  if (/間奏|独奏|ソロ/.test(n)) return 'Instrumental';
  if (/ブリッジ|^B/.test(n)) return 'Bridge';
  if (idx === 0 && total > 2) return 'Intro';
  if (idx === total - 1 && total > 2) return 'Outro';
  return 'Verse';
}

function keyPhrase(k: { tonic?: string; mode: string }) {
  const m = opt(MODES, k.mode);
  const tonic = k.tonic ? k.tonic.split('/')[0].replace('♯', '#').replace('♭', 'b') : '';
  const en = m ? (tonic ? `in ${tonic} ${m.en}` : `in ${m.en}`) : k.mode;
  const ja = m ? (k.tonic ? `${k.tonic}を主音とする${m.ja}` : m.ja) : k.mode;
  return { en, ja };
}

function trackPhrase(kb: KB, t: Track, role: Role) {
  const e = enOf(kb, t.instrument);
  const r = roleOpt(role);
  const settings: string[] = [];
  const settingsJa: string[] = [];
  for (const tech of t.settings.technique || []) {
    const te = enOf(kb, tech);
    settings.push(lower(te.en));
    settingsJa.push(tech.text);
  }
  const rg = opt(RANGES, t.settings.range);
  if (rg) (settings.push(rg.en), settingsJa.push(rg.ja));
  const dy = opt(DYNAMICS, t.settings.dynamics);
  if (dy) (settings.push(dy.en), settingsJa.push(dy.ja));
  const de = opt(DENSITIES, t.settings.density);
  if (de) (settings.push(de.en), settingsJa.push(de.ja));
  if (t.settings.rhythm) (settings.push(t.settings.rhythm), settingsJa.push(t.settings.rhythm));
  if (t.settings.free) (settings.push(t.settings.free), settingsJa.push(t.settings.free));
  return {
    en: `${lower(e.en)} ${r.en}${settings.length ? ` (${settings.join(', ')})` : ''}`,
    enShort: lower(e.en),
    ja: `${t.instrument.text}（${r.ja}${settingsJa.length ? '、' + settingsJa.join('・') : ''}）`,
    free: e.free,
  };
}

export function buildDesign(kb: KB, p: Project): Design {
  const g = p.global;
  const els: El[] = [];
  const notes: string[] = [];
  const add = (cat: string, pri: Pri, en: string, ja: string, key?: string, freeJa = false) => {
    if (!en && !ja) return;
    els.push({ key: (key || en || ja).toLowerCase().trim(), cat, pri, en: en || ja, ja: ja || en, freeJa });
  };
  const addRefs = (cat: string, refs: Ref[], firstPri: Pri, restPri: Pri, usePrompt = false) => {
    refs.forEach((r, i) => {
      const it = r.id ? kb.byId.get(r.id) : undefined;
      const e = usePrompt && it?.prompt_en_list?.[0] ? { en: it.prompt_en_list[0], free: false } : enOf(kb, r);
      add(cat, i === 0 ? firstPri : restPri, lower(e.en), r.text, r.id || e.en, e.free);
    });
  };

  // 1. ジャンル
  addRefs('genre', refsOf(g.genres), 0, 1);
  addRefs('ensemble', refsOf(g.ensembleRefs), 1, 2);
  // 2. テンポ・拍子
  const tf = isSet(g.tempoFeel) ? opt(TEMPO_FEELS, g.tempoFeel.v) : isSet(g.bpm) ? opt(TEMPO_FEELS, tempoFeelFromBpm(g.bpm.v)) : undefined;
  if (tf) add('tempo', 0, tf.en, tf.ja, 'tempofeel');
  if (isSet(g.bpm)) add('bpm', 1, `${g.bpm.v} BPM`, `${g.bpm.v} BPM`, 'bpm');
  if (isSet(g.meter)) {
    const m = opt(METERS, g.meter.v);
    add('meter', 2, m?.en || g.meter.v, m?.ja || g.meter.v, 'meter');
  }
  // 3. 調性・旋法・和声
  if (isSet(g.key)) {
    const k = keyPhrase(g.key.v);
    add('key', 2, k.en, k.ja, 'key');
  }
  addRefs('scale', refsOf(g.scales), 2, 2, true);
  if (isSet(g.harmony)) add('harmony', 2, `chord progression ${g.harmony.v}`, `コード進行 ${g.harmony.v}`, 'harmony');
  addRefs('harmony', refsOf(g.harmonyRefs), 2, 2, true);
  if (isSet(g.modulation)) add('modulation', 2, g.modulation.v === 'final_up' ? 'key change up a step for the final section' : g.modulation.v, g.modulation.v === 'final_up' ? '最後の区間で転調して上がる' : g.modulation.v, 'modulation');
  if (isNone(g.modulation)) add('modulation', 3, 'no key change', '転調なし', 'modulation');
  // 4. 感情
  addRefs('emotion', refsOf(g.emotions), 0, 1);
  // 5. 楽器（全体の役割）
  const tracksByRole = (role: Role) => p.tracks.filter((t) => t.role === role);
  const leads = tracksByRole('lead');
  leads.forEach((t, i) => {
    const ph = trackPhrase(kb, t, 'lead');
    add('lead', i === 0 ? 0 : 1, ph.en, ph.ja, `ins:${t.instrument.id || t.instrument.text}:lead`, ph.free);
  });
  let accCount = 0;
  for (const role of ['counter', 'harmony', 'bass', 'rhythm', 'pad'] as Role[]) {
    for (const t of tracksByRole(role)) {
      const ph = trackPhrase(kb, t, role);
      add('instrument', accCount < 3 ? 1 : 2, ph.en, ph.ja, `ins:${t.instrument.id || t.instrument.text}:${role}`, ph.free);
      accCount++;
    }
  }
  // 6. 歌声
  const vt = isSet(g.vocal.type) ? g.vocal.type.v : null;
  const instrumental = vt === 'instrumental';
  if (vt) {
    const v = opt(VOCAL_TYPES, vt)!;
    add('vocal', 0, v.en, v.ja.replace('（歌なし）', ''), 'vocal');
    if (!instrumental) {
      const vq = isSet(g.vocal.voice) ? opt(VOICE_QUALITIES, g.vocal.voice.v) : undefined;
      if (vq) add('vocal', 1, vq.en, `${vq.ja}声`, 'voice');
      else if (isSet(g.vocal.voice)) add('vocal', 1, g.vocal.voice.v, g.vocal.voice.v, 'voice', true);
      if (isSet(g.vocal.gender)) add('vocal', 1, { female: 'female vocals', male: 'male vocals', mixed: 'mixed male and female vocals' }[g.vocal.gender.v], { female: '女性ボーカル', male: '男性ボーカル', mixed: '男女混声' }[g.vocal.gender.v], 'gender');
      const vr = isSet(g.vocal.range) ? opt(VOICE_RANGES, g.vocal.range.v) : undefined;
      if (vr) add('vocal', 2, vr.en, `声域：${vr.ja}`, 'vrange');
      const ve = isSet(g.vocal.ensemble) ? opt(VOCAL_ENSEMBLES, g.vocal.ensemble.v) : undefined;
      if (ve) add('vocal', 1, ve.en, ve.ja, 'vens');
      addRefs('vocal', refsOf(g.vocal.techniques), 2, 2, true);
      if (vt === 'lyrics' && isSet(g.vocal.language)) {
        const ll = opt(LYRIC_LANGS, g.vocal.language.v);
        add('vocal', 1, ll?.en || `${g.vocal.language.v} lyrics`, `歌詞：${ll?.ja || g.vocal.language.v}`, 'lang', !ll?.en);
      }
    }
  }
  // 7. 旋律・リズム・表現
  addRefs('melody', refsOf(g.melody), 2, 2, true);
  addRefs('rhythm', refsOf(g.rhythm), 2, 2, true);
  addRefs('articulation', refsOf(g.articulation), 2, 2, true);
  addRefs('dynamics', refsOf(g.dynamics), 2, 2, true);
  addRefs('technique', refsOf(g.techniques), 2, 2, true);
  addRefs('form', refsOf(g.form), 2, 3, true);
  // 8. 構成（山場）
  const secs = buildSections(kb, p);
  const energies = secs.map((s) => s.energy || 0);
  if (secs.length > 1) {
    const peak = secs[energies.indexOf(Math.max(...energies))];
    if (peak && (peak.energy || 0) >= 4) add('structure', 1, `builds to a climax in the ${peak.tag.toLowerCase()}`, `「${peak.name}」で最高潮`, 'climax');
    const first = p.sections[0];
    const last = p.sections[p.sections.length - 1];
    const fp = playingTracks(p, first.id);
    const lp = playingTracks(p, last.id);
    if (fp.length === 1 && p.tracks.length > 1) add('structure', 2, `opens with solo ${lower(enOf(kb, fp[0].instrument).en)}`, `${fp[0].instrument.text}の独奏で始まる`, 'open');
    if (lp.length === 1 && p.tracks.length > 1) add('structure', 2, `ends with solo ${lower(enOf(kb, lp[0].instrument).en)}`, `${lp[0].instrument.text}の独奏で終わる`, 'close');
  }
  // 9. 時間・ループ・イントロ・終わり方
  const loop = isSet(g.loop.type) ? g.loop.type.v : null;
  if (loop && loop !== 'none') {
    const lo = opt(LOOP_TYPES, loop)!;
    add('loop', 1, lo.en, lo.ja, 'loop');
    notes.push('ループ指定はプロンプト上の設計意図であり、継ぎ目のない再現は保証されません。');
  }
  if (isSet(g.intro)) {
    const io = opt(INTRO_TYPES, g.intro.v)!;
    add('intro', 2, g.intro.v === 'custom' && g.introSec ? `${g.introSec}-second intro` : io.en, g.intro.v === 'custom' && g.introSec ? `イントロ約${g.introSec}秒` : `イントロ：${io.ja}`, 'intro');
  }
  if (isSet(g.ending)) {
    const eo = opt(ENDING_TYPES, g.ending.v)!;
    add('ending', 2, eo.en, `終わり方：${eo.ja}`, 'ending');
  }
  // 10. 音響
  addRefs('production', refsOf(g.production), 2, 3, true);
  // 11. 場面・世界観・キャラクター・用途（情景描写）
  addRefs('scene', refsOf(g.usage), 3, 3);
  addRefs('world', refsOf(g.world), 3, 3);
  addRefs('world', refsOf(g.scene), 3, 3);
  addRefs('character', refsOf(g.character), 3, 3);
  refsOf(g.purpose).forEach((r) => {
    const po = PURPOSES.find((x) => x.ja === r.text || x.id === r.id);
    add('purpose', 3, po?.en || r.text, r.text, `purpose:${r.text}`, !po);
  });
  // 12. 自由設定（利用者の入力はそのまま保持。翻訳しない）
  if (g.free.trim()) {
    if (PROPER_NOUN_RE.test(g.free) && !p.acks['C8:free']) notes.push('自由設定に実在のアーティスト・既存曲を指す可能性のある表現があるため、出力を保留しています。一般的な特徴に置き換えるか、矛盾チェックで「意図的に採用」にすると出力します（C8）。');
    else add('free', 1, g.free.trim(), g.free.trim(), 'free', true);
  }

  const exclusions = g.exclusions.map((r) => {
    const e = enOf(kb, r);
    return { en: lower(e.en), ja: r.text };
  });
  const lyrics = g.vocal.lyrics;
  const duration = isSet(g.duration) ? g.duration.v : null;
  return { els: dedupe(els), sections: secs, title: g.title || p.name, vocalType: vt, instrumental, exclusions, lyrics, duration, loop, notes };
}

/** 同義語の重複を除去（1要素1表現） */
const SYN: Record<string, string> = { 'warm': 'warm', '温かい': 'warm', 'strings': 'strings', '弦楽': 'strings' };
export function dedupe(els: El[]): El[] {
  const seen = new Map<string, El>();
  for (const e of els) {
    const k = SYN[e.key] || e.key;
    const prev = seen.get(k);
    if (!prev) seen.set(k, e);
    else if (e.pri < prev.pri) seen.set(k, e);
  }
  return els.filter((e) => seen.get(SYN[e.key] || e.key) === e);
}

export function buildSections(kb: KB, p: Project): SectionDesc[] {
  const g = p.global;
  const tp = computeTime(p);
  const out: SectionDesc[] = [];
  const vt = isSet(g.vocal.type) ? g.vocal.type.v : null;
  p.sections.forEach((s, i) => {
    const tag = sectionTag(s, i, p.sections.length, g.structureTemplate);
    const playing = playingTracks(p, s.id);
    const prev = i > 0 ? p.sections[i - 1] : null;
    const en: string[] = [];
    const ja: string[] = [];
    const leads = playing.filter((t) => effectiveRole(p, t, s.id) === 'lead');
    const others = playing.filter((t) => effectiveRole(p, t, s.id) !== 'lead');
    const ensemble = isSet(s.s.ensemble) ? s.s.ensemble.v : null;
    if (p.tracks.length) {
      if (!playing.length) {
        en.push('silence');
        ja.push('全楽器休止');
      } else if (playing.length === 1 || ensemble === 'solo') {
        en.push(`solo ${lower(enOf(kb, playing[0].instrument).en)}`);
        ja.push(`${playing[0].instrument.text}の独奏`);
      } else {
        if (leads.length) {
          en.push(`${leads.map((t) => lower(enOf(kb, t.instrument).en)).join(' and ')} ${leads.length > 1 ? 'carry' : 'carries'} the melody`);
          ja.push(`主旋律：${leads.map((t) => t.instrument.text).join('・')}`);
        }
        if (others.length) {
          en.push(others.map((t) => `${lower(enOf(kb, t.instrument).en)} ${roleShort(effectiveRole(p, t, s.id))}`).join(', '));
          ja.push(others.map((t) => `${t.instrument.text}（${roleOpt(effectiveRole(p, t, s.id)).ja}）`).join('、'));
        }
        if (ensemble === 'tutti') (en.push('full ensemble'), ja.push('合奏'));
        if (ensemble === 'small') (en.push('small ensemble'), ja.push('小編成'));
      }
      if (prev) {
        const added = playing.filter((t) => !isPlaying(p, t.id, prev.id));
        const removed = p.tracks.filter((t) => isPlaying(p, t.id, prev.id) && !isPlaying(p, t.id, s.id));
        if (added.length && playing.length > 1) (en.push(`${added.map((t) => lower(enOf(kb, t.instrument).en)).join(' and ')} ${added.length > 1 ? 'enter' : 'enters'}`), ja.push(`${added.map((t) => t.instrument.text).join('・')}が加わる`));
        if (removed.length) (en.push(`${removed.map((t) => lower(enOf(kb, t.instrument).en)).join(' and ')} ${removed.length > 1 ? 'drop out' : 'drops out'}`), ja.push(`${removed.map((t) => t.instrument.text).join('・')}が抜ける`));
      }
    }
    const energy = isSet(s.s.energy) ? s.s.energy.v : null;
    if (energy) (en.push(ENERGY_EN[energy]), ja.push(ENERGY_LABELS[energy]));
    if (isSet(s.s.bpm)) (en.push(`${s.s.bpm.v} BPM`), ja.push(`${s.s.bpm.v}BPM`));
    if (isSet(s.s.tempoFeel)) {
      const t = opt(TEMPO_FEELS, s.s.tempoFeel.v)!;
      en.push(t.en);
      ja.push(t.ja);
    }
    if (isSet(s.s.emotions)) (en.push(s.s.emotions.v.map((r) => lower(enOf(kb, r).en)).join(', ')), ja.push(s.s.emotions.v.map((r) => r.text).join('・')));
    if (isSet(s.s.dynamics)) {
      const d = opt(DYNAMICS, s.s.dynamics.v);
      en.push(d?.en || s.s.dynamics.v);
      ja.push(d?.ja || s.s.dynamics.v);
    }
    if (isSet(s.s.meter)) (en.push(opt(METERS, s.s.meter.v)?.en || s.s.meter.v), ja.push(s.s.meter.v));
    if (isSet(s.s.key)) {
      const k = keyPhrase(s.s.key.v);
      en.push(k.en);
      ja.push(k.ja);
    }
    if (isSet(s.s.chords)) (en.push(`chords ${s.s.chords.v}`), ja.push(`コード ${s.s.chords.v}`));
    if (isSet(s.s.techniques)) (en.push(s.s.techniques.v.map((r) => lower(enOf(kb, r).en)).join(', ')), ja.push(s.s.techniques.v.map((r) => r.text).join('・')));
    if (isSet(s.s.production)) (en.push(s.s.production.v.map((r) => lower(enOf(kb, r).en)).join(', ')), ja.push(s.s.production.v.map((r) => r.text).join('・')));
    // 区間ごとの楽器詳細
    for (const t of playing) {
      const c = getCell(p, t.id, s.id);
      if (c.settings) {
        const bits: string[] = [];
        const bitsJa: string[] = [];
        for (const te of c.settings.technique || []) (bits.push(lower(enOf(kb, te).en)), bitsJa.push(te.text));
        const dy = opt(DYNAMICS, c.settings.dynamics);
        if (dy) (bits.push(dy.en), bitsJa.push(dy.ja));
        const rg = opt(RANGES, c.settings.range);
        if (rg) (bits.push(rg.en), bitsJa.push(rg.ja));
        const de = opt(DENSITIES, c.settings.density);
        if (de) (bits.push(de.en), bitsJa.push(de.ja));
        if (c.settings.free) (bits.push(c.settings.free), bitsJa.push(c.settings.free));
        if (bits.length) (en.push(`${lower(enOf(kb, t.instrument).en)}: ${bits.join(', ')}`), ja.push(`${t.instrument.text}：${bitsJa.join('・')}`));
      }
    }
    // 歌声
    let vocalOn = !!vt && vt !== 'instrumental';
    if (isSet(s.s.vocal)) {
      vocalOn = s.s.vocal.v !== 'off';
      if (s.s.vocal.v === 'choir') (en.push('choir joins'), ja.push('合唱が加わる'));
      if (s.s.vocal.v === 'off' && vt && vt !== 'instrumental') (en.push('no vocals'), ja.push('歌声なし'));
      if (s.s.vocal.v === 'on' && (!vt || vt === 'instrumental')) (en.push('vocals'), ja.push('歌声あり'));
    }
    if (isSet(s.s.free)) (en.push(s.s.free.v), ja.push(s.s.free.v));
    const tr = s.transition.m === 'set' && !s.transition.off && s.transition.v && s.transition.v !== 'auto' && i < p.sections.length - 1 ? opt(TRANSITIONS, s.transition.v) : undefined;
    out.push({
      id: s.id,
      name: s.name,
      tag,
      energy,
      sec: tp.sections[i]?.sec ?? null,
      en: en.join(', '),
      ja: ja.join('、'),
      enShort: en.slice(0, 2).join(', '),
      lyrics: s.lyrics || '',
      vocalOn,
      transitionEn: tr ? `${tr.en} the next section` : '',
      transitionJa: tr ? `→ ${tr.ja}` : '',
    });
  });
  return out;
}
const roleShort = (r: Role) => ({ lead: 'melody', counter: 'countermelody', harmony: 'accompaniment', bass: 'bass', rhythm: 'rhythm', pad: 'pad' })[r];

// ---------------- サービス別出力 ----------------
export interface OutField {
  key: string;
  label: string;
  text: string;
  limit?: number;
  limitNote?: string;
  mono?: boolean;
}
export interface Omit_ {
  what: string;
  why: string;
  action: '省略' | '代替' | '簡略化' | '注記';
}
export interface Output {
  service: string;
  format: string;
  fields: OutField[];
  notes: string[];
  omitted: Omit_[];
  log: string[];
  problems: { level: 'error' | 'warning' | 'info'; msg: string }[];
}

export interface ServiceDef {
  id: string;
  name: string;
  group: 'priority' | 'other';
  status: string;
  limits: Record<string, { value: number; note: string }>;
}
export const SERVICES: ServiceDef[] = [
  { id: 'suno', name: 'Suno（Advanced / Custom）', group: 'priority', status: 'DR-04（確認日 2026-12-20）の仕様に基づく。Styles・Lyrics・Exclude・タイトルの各欄に分離', limits: {
    styles: { value: 1000, note: '暫定値：公式未公表。第三者実測1,000字（DR-04-S05）。設計推奨は900字以内' },
    lyrics: { value: 5000, note: '暫定値：公式未公表。第三者実測5,000字（DR-04-S05）' },
    exclude: { value: 1000, note: '暫定値：公式未公表。第三者実測1,000字（DR-04-S05）。設計推奨は300字以内' },
    title: { value: 100, note: '暫定値：根拠となる公式情報なし（アプリの目安）' },
  } },
  { id: 'en_generic', name: '汎用（英語）', group: 'priority', status: 'サービスを問わない英語プロンプト（TPL-01）', limits: { prompt: { value: 2000, note: 'アプリの目安値（任意に変更可）' } } },
  { id: 'ja_generic', name: '汎用（日本語）', group: 'priority', status: 'サービスを問わない日本語プロンプト（TPL-02）', limits: { prompt: { value: 1000, note: 'アプリの目安値（任意に変更可）' } } },
  { id: 'udio', name: 'Udio', group: 'other', status: 'プロンプト＋歌詞（カスタム／インスト）。現行仕様に未確認点あり（DR-04）', limits: { prompt: { value: 1000, note: '暫定値：文字数の現行仕様は未確認（DR-04）' }, lyrics: { value: 5000, note: '暫定値：未確認' } } },
  { id: 'stable', name: 'Stable Audio', group: 'other', status: '単一の記述文。歌詞欄なし。API 2/2.5 は prompt 最大10,000字・duration 1〜190秒（公式 DR-04-S16）', limits: { prompt: { value: 10000, note: '公式（API 2/2.5、DR-04-S16）' } } },
  { id: 'eleven', name: 'Eleven Music', group: 'other', status: 'prompt または composition plan（排他）。styles は英語必須（公式 DR-04-S21）', limits: { prompt: { value: 4100, note: '第三者情報（DR-04-S22）' }, plan: { value: 20000, note: 'アプリの目安値' } } },
  { id: 'lyria', name: 'Google Lyria 4', group: 'other', status: '自然言語＋タイムスタンプ付きソングプラン（公式 DR-04-S19）。専用ガイドの詳細は未確認', limits: { prompt: { value: 3000, note: 'アプリの目安値（公式上限は未確認）' } } },
  { id: 'musicgen', name: 'MusicGen', group: 'other', status: '英語の短い記述文・インスト前提。重みは CC-BY-NC 4.0（公式 DR-04-S23）', limits: { prompt: { value: 500, note: 'アプリの目安値（短い記述を推奨）' } } },
  { id: 'other', name: 'その他（Mureka・ACE-Step 等）', group: 'other', status: '仕様未確認のため汎用英語形式を案内（Mureka は Suno 型に近いとの第三者報告 DR-04-S24）', limits: { prompt: { value: 1024, note: '第三者情報（Mureka styles 1,024字 DR-04-S24）。他は未確認' } } },
];
export const FORMATS = [
  { id: 'service', ja: 'サービス別最適化' },
  { id: 'en_natural', ja: '英語・自然言語' },
  { id: 'en_tags', ja: '英語・タグ形式' },
  { id: 'ja_natural', ja: '日本語・自然言語' },
  { id: 'short', ja: '短縮版' },
  { id: 'detailed', ja: '詳細版' },
  { id: 'doc', ja: '楽曲設計書' },
];

/** 文字数上限に合わせ P3→P2→P1 の順で削る */
export function fitElements(els: El[], join: (e: El[]) => string, limit: number | undefined, log: string[], omitted: Omit_[], label: string): { text: string; kept: El[] } {
  let kept = [...els];
  let text = join(kept);
  if (!limit) return { text, kept };
  for (const pri of [3, 2, 1] as Pri[]) {
    if (text.length <= limit) break;
    const drop = kept.filter((e) => e.pri === pri);
    for (const d of drop.reverse()) {
      if (text.length <= limit) break;
      kept = kept.filter((e) => e !== d);
      text = join(kept);
      omitted.push({ what: `${label}：${d.ja}`, why: `文字数上限（${limit}字）を超えたため P${pri} を削除`, action: '省略' });
      log.push(`P${pri} 削除: ${d.en}`);
    }
  }
  return { text, kept };
}

const len = (s: string) => [...s].length;
const pickMaxPri = (format: string): Pri => (format === 'short' ? 1 : 3);

export function generate(kb: KB, p: Project): (service: string, format: string) => Output {
  const d = buildDesign(kb, p);
  return (service, format) => {
    const log: string[] = [];
    const omitted: Omit_[] = [];
    const notes: string[] = ['生成AIによる指示への追随性は未検証です（統合データの全プロンプト候補は ai_verified:false）。', ...d.notes];
    const problems: Output['problems'] = [];
    const svc = SERVICES.find((s) => s.id === service) || SERVICES[1];
    const limit = (k: string) => p.output.limits[`${service}.${k}`] ?? svc.limits[k]?.value;
    const limitNote = (k: string) => (p.output.limits[`${service}.${k}`] != null ? '利用者が変更した値' : svc.limits[k]?.note);
    const maxPri = pickMaxPri(format);
    const els = d.els.filter((e) => e.pri <= maxPri);
    if (format === 'short') for (const e of d.els.filter((x) => x.pri > 1)) omitted.push({ what: e.ja, why: '短縮版のため P2・P3 を省略', action: '省略' });
    const free = d.els.filter((e) => e.freeJa);
    if (free.length && service !== 'ja_generic' && format !== 'ja_natural')
      log.push(`自由入力 ${free.length} 件は翻訳せず原文のまま出力（${free.map((f) => f.ja).join('、')}）`);
    const fields: OutField[] = [];
    const withSections = format === 'detailed' || format === 'service';

    if (format === 'doc') {
      fields.push({ key: 'doc', label: '楽曲設計書', text: designDoc(kb, p, d), mono: true });
      return { service, format, fields, notes, omitted, log, problems };
    }

    const tagsJoin = (xs: El[]) => xs.map((e) => e.en).join(', ');
    const sectionLinesEn = d.sections.map((s) => `${s.name === s.tag ? s.tag : `${s.tag} (${s.name})`}: ${s.en || '—'}${s.transitionEn ? `; ${s.transitionEn}` : ''}`);
    const sectionLinesJa = d.sections.map((s) => `${s.name}${s.sec ? `（約${fmt(s.sec)}）` : ''}：${s.ja || '—'}${s.transitionJa ? ` ${s.transitionJa}` : ''}`);
    const naturalEn = (xs: El[], secs: boolean) => {
      const by = (c: string[]) => xs.filter((e) => c.includes(e.cat)).map((e) => e.en);
      const parts: string[] = [];
      const head = [...by(['genre', 'ensemble']), ...by(['emotion'])];
      const tempo = [...by(['tempo']), ...by(['bpm']).map((b) => `(${b})`)].join(' ');
      if (head.length || tempo) parts.push([...head, tempo].filter(Boolean).join(', ') + '.');
      const theory = [...by(['meter', 'key', 'scale', 'harmony', 'modulation'])];
      if (theory.length) parts.push(theory.join(', ') + '.');
      const ins = [...by(['lead']), ...by(['instrument'])];
      if (ins.length) parts.push(capital(ins.join(', ')) + '.');
      const voc = by(['vocal']);
      if (voc.length) parts.push(capital(voc.join(', ')) + '.');
      const mel = by(['melody', 'rhythm', 'articulation', 'dynamics', 'technique', 'form']);
      if (mel.length) parts.push(capital(mel.join(', ')) + '.');
      const st = by(['structure', 'loop', 'intro', 'ending']);
      if (secs && d.sections.length > 1) parts.push('Structure: ' + sectionLinesEn.join(' | ') + '.');
      if (st.length) parts.push(capital(st.join(', ')) + '.');
      const prod = by(['production']);
      if (prod.length) parts.push(capital(prod.join(', ')) + '.');
      const ctx = by(['scene', 'world', 'character', 'purpose']);
      if (ctx.length) parts.push('Mood context: ' + ctx.join(', ') + '.');
      const fr = by(['free']);
      if (fr.length) parts.push(fr.join(' '));
      return parts.join(' ');
    };
    const naturalJa = (xs: El[], secs: boolean) => {
      const by = (c: string[]) => xs.filter((e) => c.includes(e.cat)).map((e) => e.ja);
      const parts: string[] = [];
      const head = [...by(['genre', 'ensemble']), ...by(['emotion']), ...by(['tempo']), ...by(['bpm'])];
      if (head.length) parts.push(head.join('、') + '。');
      const theory = by(['meter', 'key', 'scale', 'harmony', 'modulation']);
      if (theory.length) parts.push(theory.join('、') + '。');
      const ins = [...by(['lead']), ...by(['instrument'])];
      if (ins.length) parts.push('楽器：' + ins.join('、') + '。');
      const voc = by(['vocal']);
      if (voc.length) parts.push(voc.join('、') + '。');
      const mel = by(['melody', 'rhythm', 'articulation', 'dynamics', 'technique', 'form']);
      if (mel.length) parts.push(mel.join('、') + '。');
      if (secs && d.sections.length > 1) parts.push('構成：' + sectionLinesJa.join(' ／ ') + '。');
      const st = by(['structure', 'loop', 'intro', 'ending']);
      if (st.length) parts.push(st.join('、') + '。');
      const prod = by(['production']);
      if (prod.length) parts.push('音響：' + prod.join('、') + '。');
      const ctx = by(['scene', 'world', 'character', 'purpose']);
      if (ctx.length) parts.push('情景：' + ctx.join('、') + '。');
      const fr = by(['free']);
      if (fr.length) parts.push(fr.join(' '));
      if (d.exclusions.length) parts.push('除外：' + d.exclusions.map((x) => x.ja).join('、') + '。');
      return parts.join('');
    };
    const exclusionsEn = [...d.exclusions.map((x) => x.en)];

    const genericOut = (lang: 'en' | 'ja', style: 'natural' | 'tags') => {
      const L = limit('prompt');
      const secs = format !== 'short';
      let r;
      if (lang === 'ja') r = fitElements(els, (x) => naturalJa(x, secs), L, log, omitted, 'プロンプト');
      else if (style === 'tags') {
        r = fitElements(els, tagsJoin, L, log, omitted, 'プロンプト');
        if (d.sections.length > 1 && secs) omitted.push({ what: '区間ごとの構成記述', why: 'タグ形式では区間記述を含めない（詳細版・自然言語で出力）', action: '簡略化' });
      } else r = fitElements(els, (x) => naturalEn(x, secs) + (exclusionsEn.length ? ` Avoid: ${exclusionsEn.join(', ')}.` : ''), L, log, omitted, 'プロンプト');
      fields.push({ key: 'prompt', label: lang === 'ja' ? 'プロンプト（日本語）' : style === 'tags' ? 'プロンプト（英語タグ）' : 'プロンプト（英語）', text: r.text, limit: L, limitNote: limitNote('prompt') });
      if (style === 'tags' && exclusionsEn.length) fields.push({ key: 'exclude', label: '除外（別欄がある場合）', text: exclusionsEn.join(', ') });
      lyricsField('lyrics', '歌詞（別欄がある場合）', lang === 'en' && style === 'tags');
    };
    const lyricsField = (key: string, label: string, simple = false) => {
      if (d.instrumental || !d.vocalType) return;
      const txt = lyricsText(d, p, simple);
      if (txt) fields.push({ key, label, text: txt, limit: limit('lyrics'), limitNote: limitNote('lyrics'), mono: true });
    };

    if (format === 'en_natural' || (service === 'en_generic' && (format === 'service' || format === 'short' || format === 'detailed'))) {
      genericOut('en', 'natural');
    } else if (format === 'ja_natural' || service === 'ja_generic') {
      genericOut('ja', 'natural');
      notes.push('日本語プロンプトは英語より劣るとは限りません。どちらが良いかは生成実験で確認してください（未検証）。');
    } else if (format === 'en_tags') {
      genericOut('en', 'tags');
    } else if (service === 'suno') {
      // Title
      fields.push({ key: 'title', label: '楽曲タイトル（Song Title）', text: d.title, limit: limit('title'), limitNote: limitNote('title') });
      // Styles
      const styleEls = [...els];
      if (d.instrumental && !styleEls.some((e) => e.cat === 'vocal')) styleEls.unshift({ key: 'vocal', cat: 'vocal', pri: 0, en: 'instrumental', ja: 'インスト' });
      const sty = fitElements(styleEls, tagsJoin, limit('styles'), log, omitted, 'Styles');
      fields.push({ key: 'styles', label: 'Styles（スタイル）', text: sty.text, limit: limit('styles'), limitNote: limitNote('styles') });
      // Lyrics
      const ly = sunoLyrics(d, p, withSections);
      if (ly.note) notes.push(ly.note);
      fields.push({ key: 'lyrics', label: 'Lyrics（歌詞・構成タグ）', text: ly.text, limit: limit('lyrics'), limitNote: limitNote('lyrics'), mono: true });
      // Exclude
      const ex = [...exclusionsEn];
      if (d.instrumental) for (const v of ['vocals', 'singing', 'choir']) if (!ex.includes(v)) ex.push(v);
      fields.push({ key: 'exclude', label: 'Exclude Styles（除外）', text: ex.join(', '), limit: limit('exclude'), limitNote: limitNote('exclude') });
      if (ex.length > 6) notes.push('除外は2〜6個程度が実用的という第三者報告があります（DR-04-S06、未検証）。');
      // Settings guidance
      const set: string[] = [];
      if (d.instrumental) set.push('Instrumental：画面に切替がある場合はオン（切替の有無は報告が割れているため画面で確認。DR-04-S08 ほか）');
      if (isSet(p.global.vocal.gender)) set.push(`Vocal Gender：${{ female: 'Female', male: 'Male', mixed: '指定しない（男女混声はStylesで指定）' }[p.global.vocal.gender.v]}`);
      set.push('Variety：Stylesのタグを保ちたい場合は 0（公式 DR-04-S04）');
      set.push('Weirdness・Style Influence：任意（推奨値の根拠となるデータなし）');
      if ((d.duration || 0) > 240) set.push('Max Mode：長尺・一貫性向けの追加クレジット機能（公式 DR-04-S04）。必要に応じて');
      fields.push({ key: 'settings', label: 'その他の設定案内（入力欄ではありません）', text: set.map((s) => '・' + s).join('\n') });
      if (d.duration) omitted.push({ what: `楽曲時間（${fmt(d.duration)}）`, why: 'Sunoの入力欄に長さの指定欄はない（DR-04）', action: '代替' }), log.push('長さ指定 → 構成タグの区間数で間接的に表現');
      if (d.exclusions.length && els.some((e) => e.en.startsWith('no '))) notes.push('Styles内の「no X」は補助的で、語自体が要素を引き込む場合があるとの報告（DR-04-S06）。除外はExclude欄へ。');
    } else if (service === 'udio') {
      const pr = fitElements(els, tagsJoin, limit('prompt'), log, omitted, 'プロンプト');
      fields.push({ key: 'prompt', label: 'プロンプト', text: pr.text, limit: limit('prompt'), limitNote: limitNote('prompt') });
      if (d.instrumental) fields.push({ key: 'mode', label: '歌詞モード', text: 'Instrumental（インスト）モードを選択' });
      else {
        const txt = lyricsText(d, p, false);
        fields.push({ key: 'lyrics', label: '歌詞（Custom）', text: txt || '（歌詞未入力。必要に応じて自動歌詞モード）', limit: limit('lyrics'), limitNote: limitNote('lyrics'), mono: true });
        notes.push('Udio公式はガイドタグを「確実に効く命令ではなく、効いたものの一覧」と明記しています（DR-04-S12）。');
      }
      if (exclusionsEn.length) {
        fields.push({ key: 'negative', label: '除外（negative欄がある場合のみ）', text: exclusionsEn.join(', ') });
        omitted.push({ what: '除外指定', why: 'negative欄の現行仕様は未確認（DR-04）', action: '注記' });
      }
      if (d.duration) omitted.push({ what: `楽曲時間（${fmt(d.duration)}）`, why: '生成長は32秒または2分10秒、Extendで延長（公式 DR-04-S13）', action: '代替' });
      notes.push('Udioは移行期の規約で商用・ダウンロード不可の可能性があるとの報告があります（DR-04-S14/S15）。');
    } else if (service === 'stable' || service === 'musicgen') {
      const isMg = service === 'musicgen';
      const arc = arcSentence(d);
      const base = (xs: El[]) => {
        const s = naturalEn(xs.filter((e) => e.cat !== 'vocal' || isMg === false), false);
        return (s + (arc ? ' ' + arc : '')).trim();
      };
      let pool = els;
      if (isMg) pool = els.filter((e) => !['vocal'].includes(e.cat));
      const pr = fitElements(pool, base, limit('prompt'), log, omitted, 'プロンプト');
      let text = pr.text;
      if (d.instrumental || isMg) text = text.replace(/instrumental, no vocals\.?/i, '').trim() + ' Instrumental only.';
      fields.push({ key: 'prompt', label: isMg ? '記述文（英語）' : 'プロンプト（単一の記述文）', text, limit: limit('prompt'), limitNote: limitNote('prompt') });
      if (!d.instrumental && d.vocalType) omitted.push({ what: '歌詞・歌声', why: isMg ? 'MusicGenは現実的なボーカル生成不可（公式 DR-04-S23）' : 'Stable Audioに歌詞欄なし（DR-04）', action: '省略' });
      if (d.sections.length > 1) log.push('構成タグ → 展開文（starts / builds / ends）へ変換');
      if (exclusionsEn.length) omitted.push({ what: `除外（${d.exclusions.map((x) => x.ja).join('、')}）`, why: isMg ? '除外指定に非対応（DR-04）' : 'API 2/2.5 に negative_prompt 欄なし（公式 DR-04-S16）。3系 base のみ有効', action: '省略' });
      if (els.some((e) => e.cat === 'harmony')) {
        omitted.push({ what: 'コード進行の具体値', why: '精密値は再現されにくいとして和声の性格表現へ（DR-04 downgrade、未検証）', action: '簡略化' });
      }
      if (!isMg) {
        const dur = d.duration ? Math.min(190, Math.max(1, Math.round(d.duration))) : null;
        fields.push({ key: 'duration', label: 'duration（秒）設定', text: dur ? `${dur}` : '未指定（既定190秒）' });
        if (d.duration && d.duration > 190) problems.push({ level: 'warning', msg: `Stable Audio（API 2/2.5）の duration は最大190秒です（指定 ${fmt(d.duration)}）` });
        notes.push('Stable Audioは公式indexで全プラン商用ライセンスとされています（DR-04-S18、価格・条件は変動前提）。');
      } else notes.push('MusicGenは英語記述で訓練され他言語では性能が下がると公式に明記（DR-04-S23）。重みは CC-BY-NC 4.0（非商用）。');
    } else if (service === 'eleven') {
      const plan = elevenPlan(kb, p, d, els);
      fields.push({ key: 'plan', label: 'composition plan（JSON）', text: plan, limit: limit('plan'), limitNote: limitNote('plan'), mono: true });
      const pr = fitElements(els, (x) => naturalEn(x, true), limit('prompt'), log, omitted, 'prompt');
      fields.push({ key: 'prompt', label: 'prompt（composition plan の代わりに使う場合）', text: pr.text, limit: limit('prompt'), limitNote: limitNote('prompt') });
      notes.push('Eleven Music は prompt と composition plan のどちらか一方を使います（排他、公式 DR-04-S21）。styles は英語必須、歌詞は任意言語。');
      if (free.length) problems.push({ level: 'warning', msg: 'styles は英語必須ですが、日本語の自由入力が含まれています' });
    } else if (service === 'lyria') {
      const plan = lyriaPlan(kb, p, d, els);
      fields.push({ key: 'prompt', label: 'プロンプト＋ソングプラン', text: plan, limit: limit('prompt'), limitNote: limitNote('prompt'), mono: true });
      const meterV = isSet(p.global.meter) ? p.global.meter.v : '';
      if (/^(5|7|9)\//.test(meterV) || p.sections.some((s) => isSet(s.s.meter)))
        notes.push('Lyria 4 は複雑な拍子変化が改善中の制限事項として公式に挙げられています（DR-04-S19）。');
      notes.push('Lyria 4 専用ガイドの詳細は未確認。旧Lyria系の公式ガイドの枠組み（ジャンル→ムード→編成→テンポ→歌声→歌詞）に準拠（DR-04-S20、index）。');
    } else {
      genericOut('en', 'tags');
      notes.push('このサービスは統合データで仕様が十分に確認できていないため、汎用英語タグ形式を案内しています。');
    }

    // 文字数チェック
    for (const f of fields) {
      if (f.limit && len(f.text) > f.limit) problems.push({ level: 'error', msg: `「${f.label}」が${len(f.text)}字で上限（${f.limit}字）を超えています（必須要素 P0 のみでも収まらない、または歌詞が長い）` });
    }
    if (!d.els.some((e) => e.pri === 0)) problems.push({ level: 'info', msg: '必須核（P0：歌声の有無・ジャンル・感情・主役楽器・テンポ感）が未指定です。おまかせの項目は生成AIに委ねられます' });
    return { service, format, fields, notes, omitted, log, problems };
  };
}

const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function arcSentence(d: Design): string {
  if (d.sections.length < 2) return '';
  const first = d.sections[0];
  const last = d.sections[d.sections.length - 1];
  const peak = d.sections.reduce((a, b) => ((b.energy || 0) > (a.energy || 0) ? b : a));
  const parts = [`Starts with ${first.enShort || 'a quiet opening'}`];
  if (peak !== first && peak !== last) parts.push(`builds to ${peak.enShort || 'a climax'}`);
  parts.push(`ends with ${last.enShort || 'a gentle close'}`);
  return parts.join(', ') + '.';
}

function lyricsText(d: Design, p: Project, simple: boolean): string {
  const sec = d.sections.filter((s) => s.lyrics.trim());
  if (sec.length) return d.sections.map((s) => (p.global.vocal.useStructureTags ? `[${s.tag}]\n` : '') + (s.lyrics.trim() || '')).join('\n\n').trim();
  if (simple || !p.global.vocal.useStructureTags) return d.lyrics.trim();
  return d.lyrics.trim();
}

function sunoLyrics(d: Design, p: Project, withSections: boolean): { text: string; note?: string } {
  const cue = (s: SectionDesc) => {
    const c = s.enShort ? `: ${s.enShort}` : '';
    return `[${s.tag}${c}]`;
  };
  if (d.instrumental) {
    if (p.output.sunoInstrumentalLyrics === 'empty') return { text: '', note: 'インストのため Lyrics は空欄にしています（Suno画面のプレースホルダ「Leave this empty for an instrumental」に基づく第三者報告 DR-04-S08）。構成タグのみを入れる方式は設定で切替可能（効果は未検証）。' };
    return { text: d.sections.map(cue).join('\n') + '\n[Instrumental]', note: 'インストで構成タグのみを Lyrics に記載しています。歌声が入らないことは保証されません（未検証）。Exclude と Instrumental 設定を併用してください。' };
  }
  const vt = d.vocalType;
  if (vt && vt !== 'lyrics') {
    const vo = ({ wordless_voice: 'wordless vocalise', wordless_choir: 'wordless choir, ooh-aah', humming: 'humming', scat: 'scat', invented_language: 'invented-language vocals' } as Record<string, string>)[vt];
    return { text: d.sections.map((s) => `[${s.tag}${s.vocalOn ? `: ${vo}` : ': instrumental'}]`).join('\n'), note: '歌詞なし歌唱の指定は構成タグのキューで表現しています（第三者・経験則、未検証 SUNO-K-11）。' };
  }
  const sec = d.sections.filter((s) => s.lyrics.trim());
  if (sec.length) {
    return { text: d.sections.map((s) => `${p.global.vocal.useStructureTags ? cue(s) + '\n' : ''}${s.lyrics.trim() || (s.vocalOn ? '' : '[Instrumental]')}`).join('\n\n').trim() };
  }
  if (!d.lyrics.trim()) return { text: withSections && p.global.vocal.useStructureTags ? d.sections.map(cue).join('\n') : '', note: '歌詞が未入力です。歌詞の自動生成は行いません。' };
  if (/\[[A-Za-z][^\]]*\]/.test(d.lyrics)) return { text: d.lyrics.trim(), note: '入力された歌詞に構成タグが含まれているため、そのまま出力しています。' };
  if (!p.global.vocal.useStructureTags) return { text: d.lyrics.trim() };
  return { text: `${cue(d.sections.find((s) => s.vocalOn) || d.sections[0])}\n${d.lyrics.trim()}`, note: '歌詞は区間に分けて入力されていないため、最初の歌唱区間のタグの後にまとめて配置しました。区間ごとの歌詞は楽曲構成エディターで入力できます。' };
}

function elevenPlan(kb: KB, p: Project, d: Design, els: El[]): string {
  const global = els.filter((e) => ['genre', 'emotion', 'tempo', 'bpm', 'key', 'meter', 'lead', 'instrument', 'vocal', 'loop', 'production'].includes(e.cat)).map((e) => e.en);
  const neg = [...d.exclusions.map((x) => x.en)];
  if (d.instrumental) neg.push('vocals');
  const chunks = d.sections.map((s, i) => {
    const ms = s.sec ? Math.min(120000, Math.max(3000, Math.round(s.sec * 1000))) : null;
    const styles = i === 0 ? global.slice(0, 7) : [];
    const extra = s.en ? s.en.split(', ').slice(0, 6) : [];
    return {
      section_name: s.tag,
      positive_styles: [...styles, ...extra].slice(0, 50),
      negative_styles: neg.slice(0, 50),
      duration_ms: ms ?? '（未定：3000〜120000の範囲で指定）',
      lines: s.lyrics.trim() ? s.lyrics.trim().split('\n') : [],
    };
  });
  return JSON.stringify({ sections: chunks }, null, 2) + '\n\n// 注：フィールド構成は DR-04 の公式要約（chunk ごとに text・positive_styles・negative_styles・duration）を基にした設計案です。実際のAPIフィールド名は公式ドキュメントで確認してください。';
}

function lyriaPlan(kb: KB, p: Project, d: Design, els: El[]): string {
  const head = els.filter((e) => !(d.instrumental && e.cat === 'vocal')).map((e) => e.en).join(', ');
  let t = 0;
  const lines = d.sections.map((s) => {
    const start = t;
    if (s.sec) t += s.sec;
    const ts = s.sec ? `${clock(start)}–${clock(t)}` : '—';
    return `${ts} ${s.tag}${s.name !== s.tag ? ` (${s.name})` : ''}: ${s.en}${s.transitionEn ? ` → ${s.transitionEn}` : ''}`;
  });
  const ly = !d.instrumental && d.vocalType === 'lyrics' ? lyricsText(d, p, false) : '';
  return `${head ? capital(head) + '.' : ''}${d.instrumental ? ' Instrumental, no vocals.' : ''}\n\nSong plan:\n${lines.join('\n')}${ly ? `\n\nLyrics:\n${ly}` : ''}`;
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

// ---------------- 楽曲設計書 ----------------
const modeText = (f: Field<unknown> | undefined, show: (v: any) => string) => {
  if (!f) return 'おまかせ';
  const off = f.off ? '（無効化中）' : '';
  if (f.m === 'auto') return 'おまかせ';
  if (f.m === 'unset') return '指定なし';
  if (f.m === 'none') return 'なし';
  if (f.m === 'inherit') return '継承';
  return show(f.v) + off;
};
const refsText = (v: Ref[]) => v.map((r) => r.text + (r.id ? '' : '（自由入力）')).join('、');

export function designDoc(kb: KB, p: Project, d: Design): string {
  const g = p.global;
  const tp = computeTime(p);
  const L: string[] = [];
  L.push(`# 楽曲設計書：${d.title}`, '', `作成：音楽プロンプト工房 v1.0.0 ／ プロジェクト「${p.name}」／ 更新 ${p.updatedAt.slice(0, 16).replace('T', ' ')}`, '');
  L.push('※ 本書は楽曲の設計意図をまとめたものです。生成AIによる再現は保証されません（全プロンプト候補 ai_verified:false）。', '');
  L.push('## 基本設定');
  const row = (k: string, v: string) => L.push(`- ${k}：${v}`);
  row('用途', modeText(g.purpose, refsText));
  row('感情・印象', modeText(g.emotions, refsText));
  row('情景', modeText(g.scene, refsText));
  row('世界観', modeText(g.world, refsText));
  row('使用場面', modeText(g.usage, refsText));
  row('キャラクター', modeText(g.character, refsText));
  row('ジャンル', modeText(g.genres, refsText));
  row('楽器編成', modeText(g.ensembleRefs, refsText));
  row('テンポ感', modeText(g.tempoFeel, (v) => opt(TEMPO_FEELS, v)?.ja || v));
  row('BPM', modeText(g.bpm, String));
  row('拍子', modeText(g.meter, String));
  row('調性・旋法', modeText(g.key, (v) => keyPhrase(v).ja));
  row('音階・旋法（理論）', modeText(g.scales, refsText));
  row('コード進行', modeText(g.harmony, String));
  row('転調', modeText(g.modulation, (v) => (v === 'final_up' ? '最後で上へ転調' : v)));
  row('旋律', modeText(g.melody, refsText));
  row('リズム', modeText(g.rhythm, refsText));
  row('アーティキュレーション', modeText(g.articulation, refsText));
  row('ダイナミクス', modeText(g.dynamics, refsText));
  row('演奏技法', modeText(g.techniques, refsText));
  row('音響・ミキシング', modeText(g.production, refsText));
  row('構成・編曲理論', modeText(g.form, refsText));
  L.push('', '## 歌声・歌詞');
  row('種類', modeText(g.vocal.type, (v) => opt(VOCAL_TYPES, v)?.ja || v));
  row('声質', modeText(g.vocal.voice, (v) => opt(VOICE_QUALITIES, v)?.ja || v));
  row('声域', modeText(g.vocal.range, (v) => opt(VOICE_RANGES, v)?.ja || v));
  row('性別', modeText(g.vocal.gender, (v) => ({ female: '女性', male: '男性', mixed: '男女' })[v as string] || v));
  row('人数', modeText(g.vocal.ensemble, (v) => opt(VOCAL_ENSEMBLES, v)?.ja || v));
  row('歌詞の言語', modeText(g.vocal.language, (v) => opt(LYRIC_LANGS, v)?.ja || v));
  if (g.vocal.lyrics.trim()) L.push('', '```', g.vocal.lyrics.trim(), '```');
  L.push('', '## 楽器編成（役割）');
  if (!p.tracks.length) L.push('- （楽器未選択：おまかせ）');
  for (const t of p.tracks) L.push(`- ${t.instrument.text}${t.instrument.id ? ` [${t.instrument.id}]` : '（自由入力）'}：${roleOpt(t.role).ja}${Object.keys(t.settings).length ? ` ／ ${JSON.stringify(t.settings)}` : ''}`);
  L.push('', '## 楽曲構成');
  L.push(`テンプレート：${TEMPLATES.find((x) => x.id === g.structureTemplate)?.ja || g.structureTemplate}`, '');
  d.sections.forEach((s, i) => {
    L.push(`${i + 1}. ${s.name} [${s.tag}]（${tp.sections[i]?.basis || ''}${s.sec ? `：約${fmt(s.sec)}` : ''}）`);
    L.push(`   ${s.ja || '—'}`);
    if (s.transitionJa) L.push(`   ${s.transitionJa}`);
  });
  if (p.tracks.length && p.sections.length) {
    L.push('', '### 楽器構成表（○演奏 ・休止 ★主旋律）');
    L.push(['楽器', ...p.sections.map((s) => s.name)].join(' | '));
    for (const t of p.tracks) {
      L.push([`${t.instrument.text}`, ...p.sections.map((s) => {
        const c = getCell(p, t.id, s.id);
        if (c.state === 'rest') return '・';
        const r = effectiveRole(p, t, s.id);
        return r === 'lead' ? '★' : `○${r !== t.role ? `(${roleOpt(r).ja})` : ''}`;
      })].join(' | '));
    }
  }
  L.push('', '## 時間・ループ');
  row('楽曲の長さ', modeText(g.duration, (v) => fmt(v)));
  row('区間の合計（概算）', tp.sum != null ? fmt(tp.sum) : '算出不可（おまかせ区間あり）');
  row('ループ', modeText(g.loop.type, (v) => opt(LOOP_TYPES, v)?.ja || v) + (isSet(g.loop.type) && g.loop.type.v === 'range' ? `（${p.sections.find((s) => s.id === g.loop.start)?.name}〜${p.sections.find((s) => s.id === g.loop.end)?.name}）` : ''));
  row('イントロ', modeText(g.intro, (v) => opt(INTRO_TYPES, v)?.ja || v));
  row('終わり方', modeText(g.ending, (v) => opt(ENDING_TYPES, v)?.ja || v));
  L.push('', '## 除外したい要素', g.exclusions.length ? g.exclusions.map((x) => `- ${x.text}`).join('\n') : '- なし');
  L.push('', '## 自由設定', g.free.trim() || '（なし）');
  L.push('', '---', '時間は BPM・拍子・小節数からの設計上の概算です。目標時間やループはプロンプト上の設計意図であり、生成AIによる正確な再現を保証しません。');
  return L.join('\n');
}

export { jaName };
