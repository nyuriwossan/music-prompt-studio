// 楽曲時間の概算（設計上の目安。テンポ変化などがあるため正確な再生時間ではない）
import type { Project, Section } from './types';
import { isSet } from './defaults';
import { TEMPO_FEELS, beatsPerBar } from '../data/vocab';

export interface SectionTime {
  id: string;
  name: string;
  sec: number | null;
  basis: string;
  estimated: boolean;
}
export interface TimeIssue {
  level: 'error' | 'warning' | 'info';
  code: string;
  msg: string;
}
export interface TimePlan {
  total: number | null; // 目標全体時間
  sections: SectionTime[];
  sum: number | null; // 区間の算出合計（算出できない区間があれば null）
  issues: TimeIssue[];
}

export function sectionBpm(p: Project, s: Section): { bpm: number; estimated: boolean } {
  if (isSet(s.s.bpm)) return { bpm: s.s.bpm.v, estimated: false };
  if (isSet(p.global.bpm)) return { bpm: p.global.bpm.v, estimated: false };
  const feel = isSet(s.s.tempoFeel) ? s.s.tempoFeel.v : isSet(p.global.tempoFeel) ? p.global.tempoFeel.v : 'medium';
  return { bpm: TEMPO_FEELS.find((t) => t.id === feel)!.typical, estimated: true };
}
export function sectionMeter(p: Project, s: Section): { meter: string; estimated: boolean } {
  if (isSet(s.s.meter)) return { meter: s.s.meter.v, estimated: false };
  if (isSet(p.global.meter)) return { meter: p.global.meter.v, estimated: false };
  return { meter: '4/4', estimated: true };
}

export function computeTime(p: Project): TimePlan {
  const total = isSet(p.global.duration) ? p.global.duration.v : null;
  const issues: TimeIssue[] = [];
  const res: SectionTime[] = [];
  let fixed = 0;
  let ratioSum = 0;
  let autoCount = 0;
  let barsEstimated = false;
  for (const s of p.sections) {
    const L = s.length;
    if (L.mode === 'sec' && L.value) {
      res.push({ id: s.id, name: s.name, sec: L.value, basis: `${L.value}秒（指定）`, estimated: false });
      fixed += L.value;
    } else if (L.mode === 'bars' && L.value) {
      const { bpm, estimated: be } = sectionBpm(p, s);
      const { meter, estimated: me } = sectionMeter(p, s);
      const bpb = beatsPerBar(meter);
      if (!bpb) {
        res.push({ id: s.id, name: s.name, sec: null, basis: `${L.value}小節（拍感なしのため秒換算不可）`, estimated: true });
        issues.push({ level: 'warning', code: 'BARS_FREE', msg: `「${s.name}」は小節数指定ですが拍子が「拍感なし」のため秒に換算できません` });
        continue;
      }
      const sec = (L.value * bpb * 60) / bpm;
      if (be || me) barsEstimated = true;
      res.push({ id: s.id, name: s.name, sec, basis: `${L.value}小節 × ${meter} @ ${bpm}BPM${be || me ? '（目安値で概算）' : ''}`, estimated: true });
      fixed += sec;
    } else if (L.mode === 'ratio' && L.value) {
      ratioSum += L.value;
      if (total) res.push({ id: s.id, name: s.name, sec: (total * L.value) / 100, basis: `全体の${L.value}%`, estimated: false });
      else res.push({ id: s.id, name: s.name, sec: null, basis: `全体の${L.value}%（全体時間が未指定）`, estimated: true });
    } else {
      autoCount++;
      res.push({ id: s.id, name: s.name, sec: null, basis: 'おまかせ', estimated: true });
    }
  }
  const ratioSec = total ? (total * ratioSum) / 100 : 0;
  if (ratioSum > 0 && !total) issues.push({ level: 'warning', code: 'RATIO_NO_TOTAL', msg: '割合指定の区間がありますが、楽曲全体の長さが「おまかせ」です。全体の長さを指定してください' });
  if (ratioSum > 100.5) issues.push({ level: 'error', code: 'RATIO_OVER', msg: `割合指定の合計が${ratioSum}%で100%を超えています` });
  if (total) {
    const remain = total - fixed - ratioSec;
    if (autoCount > 0) {
      const each = remain / autoCount;
      for (const r of res) if (r.basis === 'おまかせ') {
        r.sec = each > 0 ? each : 0;
        r.basis = each > 0 ? '残り時間を均等配分（目安）' : '残り時間なし';
      }
      if (remain <= 0) issues.push({ level: 'warning', code: 'NO_REMAIN', msg: '指定済み区間だけで全体時間を使い切っているため、「おまかせ」区間に時間が残りません' });
    }
    const sum = fixed + ratioSec + (autoCount > 0 ? Math.max(remain, 0) : 0);
    if (sum > total * 1.05 + 1) issues.push({ level: 'warning', code: 'OVER_TOTAL', msg: `区間の合計（約${fmt(sum)}）が楽曲全体の長さ（${fmt(total)}）を超えています` });
    if (autoCount === 0 && sum < total * 0.9 - 1) issues.push({ level: 'warning', code: 'UNDER_TOTAL', msg: `区間の合計（約${fmt(sum)}）が楽曲全体の長さ（${fmt(total)}）より短くなっています` });
  }
  const mixed = new Set(p.sections.map((s) => s.length.mode).filter((m) => m !== 'auto'));
  if (mixed.size > 1) issues.push({ level: 'info', code: 'MIXED', msg: '秒数・小節数・割合の指定方式が混在しています。合計は概算です' });
  if (barsEstimated) issues.push({ level: 'info', code: 'BARS_EST', msg: '小節数からの換算に、未指定のBPM・拍子の目安値（ふつう=100BPM、4/4）を使っています' });
  if (p.sections.some((s) => ['accel', 'rit'].includes(s.transition.v || '') && s.transition.m === 'set')) issues.push({ level: 'info', code: 'TEMPO_CHANGE', msg: 'テンポ変化を含むため、時間は設計上の概算です' });
  const sum = res.every((r) => r.sec !== null) ? res.reduce((a, r) => a + (r.sec || 0), 0) : null;
  return { total, sections: res, sum, issues };
}

export function fmt(sec: number | null | undefined): string {
  if (sec == null || isNaN(sec)) return '—';
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  return m ? `${m}分${String(s % 60).padStart(2, '0')}秒` : `${s}秒`;
}
