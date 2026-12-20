// AIアレンジ相談：現在の共通楽曲設計データから、外部の生成AI（ChatGPT・Claude・Gemini 等）に渡す
// 単独で使える相談用の指示書を組み立てる。外部AI APIは使わず、コピー・テキスト出力で連携する。
import type { KB } from '../data/kb';
import type { Project, Field, Ref, Section, ConsultScope } from '../model/types';
import { isSet } from '../model/defaults';
import { effectiveRole, getCell, isPlaying, playingTracks } from '../model/ops';
import { computeTime, fmt } from '../model/time';
import {
  roleOpt, TEMPO_FEELS, METERS, MODES, VOCAL_TYPES, VOICE_QUALITIES, VOICE_RANGES, VOCAL_ENSEMBLES, LYRIC_LANGS,
  TRANSITIONS, LOOP_TYPES, INTRO_TYPES, ENDING_TYPES, ENERGY_LABELS, ENSEMBLE_SIZES, DYNAMICS, DENSITIES, RANGES, TEMPLATES,
} from '../data/vocab';
import { generate, SERVICES, sectionTag } from './prompt';
import { checkConflicts } from './conflicts';
import { exportProject } from '../model/migrate';

export const SCOPES: { id: ConsultScope; ja: string; plain: string; instruction: string }[] = [
  {
    id: 'strict',
    ja: '設定厳守',
    plain: '指定した楽器・構成・音楽理論などは変えず、プロンプトの表現や記述順序だけを整える',
    instruction:
      '利用者が指定した楽器・役割・構成・テンポ・拍子・調性・和声・演奏技法などの設定は変更しないでください。調整してよいのは、プロンプトの表現・語の選び方・記述順序・欄への振り分けだけです。設定そのものに問題があると考える場合は、変更せずに「問題点・理由・代替案」として別に示してください。',
  },
  {
    id: 'adjust',
    ja: '調整を許可',
    plain: '基本設計は保ちつつ、足りない要素の補完・矛盾の解消・楽器編成や演奏技法の改善まで行う',
    instruction:
      '基本設計（用途・感情・世界観・主な楽器・構成の骨格）は維持してください。そのうえで、不足している要素の補完、矛盾の解消、楽器編成・役割・演奏技法・展開の改善を行って構いません。変更した箇所は必ず一覧にし、理由を書いてください。',
  },
  {
    id: 'bold',
    ja: '大胆なアレンジ',
    plain: '制作目的は保ちつつ、楽器・ジャンル・テンポ・構成などの変更も提案してよい',
    instruction:
      '利用者の制作目的（用途・伝えたい感情や情景）は維持してください。それを満たす範囲で、楽器・ジャンル・テンポ・拍子・楽曲構成などを大きく変える提案をして構いません。元の設計との違いと、その変更で何が良くなるかを明示してください。',
  },
];

export const PURPOSES_C: { id: string; ja: string }[] = [
  { id: 'coherence', ja: '音楽的な整合性の確認' },
  { id: 'prompt', ja: 'プロンプトの最適化' },
  { id: 'missing_ins', ja: '不足している楽器の提案' },
  { id: 'ensemble', ja: '楽器編成の調整' },
  { id: 'roles', ja: '主旋律・対旋律・伴奏の改善' },
  { id: 'development', ja: '楽曲展開の改善' },
  { id: 'techniques', ja: '演奏技法の提案' },
  { id: 'theory', ja: '音楽理論の補完' },
  { id: 'tempo', ja: 'テンポ・リズムの調整' },
  { id: 'production', ja: '音響表現の改善' },
  { id: 'loop', ja: 'ループ向けの調整' },
  { id: 'alt', ja: '別アレンジの提案' },
  { id: 'reference', ja: '参考楽曲の特徴の反映' },
  { id: 'feedback', ja: '生成結果を踏まえた再調整' },
];

export const REF_ELEMENTS: { id: string; ja: string }[] = [
  { id: 'melody', ja: '旋律の特徴' },
  { id: 'ensemble', ja: '楽器編成' },
  { id: 'timbre', ja: '音色' },
  { id: 'tempo', ja: 'テンポ' },
  { id: 'meter', ja: '拍子' },
  { id: 'rhythm', ja: 'リズム' },
  { id: 'harmony', ja: '和声' },
  { id: 'structure', ja: '楽曲構成' },
  { id: 'climax', ja: '盛り上がり' },
  { id: 'technique', ja: '演奏技法' },
  { id: 'vocal', ja: '歌声' },
  { id: 'production', ja: '音響' },
  { id: 'mood', ja: '全体の雰囲気' },
];

/** 変更禁止にできる項目（AIアレンジ相談用） */
export const FIXABLE: { id: string; ja: string }[] = [
  { id: 'instruments', ja: '楽器編成' },
  { id: 'roles', ja: '各楽器の役割' },
  { id: 'structure', ja: '楽曲構成（区間の並び）' },
  { id: 'tempo', ja: 'テンポ・BPM' },
  { id: 'meter', ja: '拍子' },
  { id: 'key', ja: '調性・旋法' },
  { id: 'harmony', ja: '和声・コード進行' },
  { id: 'genre', ja: 'ジャンル' },
  { id: 'emotion', ja: '感情・印象' },
  { id: 'vocal', ja: '歌声の有無・種類' },
  { id: 'lyrics', ja: '歌詞（原文のまま）' },
  { id: 'duration', ja: '楽曲時間・ループ' },
  { id: 'exclusions', ja: '除外要素' },
];
/** ランダム生成の固定（🔒）を相談上の固定項目として読み替える対応 */
const LOCK_MAP: Record<string, string> = {
  'global.emotions': 'emotion', 'global.genres': 'genre', 'global.tempoFeel': 'tempo', 'global.bpm': 'tempo', 'global.meter': 'meter',
  'global.key': 'key', 'global.vocal.type': 'vocal', 'global.duration': 'duration', 'global.loop.type': 'duration', tracks: 'instruments', structure: 'structure',
};
const LOCK_LABEL: Record<string, string> = {
  'global.purpose': '用途', 'global.scene': '情景', 'global.world': '世界観', 'global.usage': '使用場面', 'global.character': 'キャラクター', 'global.intro': 'イントロ', 'global.ending': '終わり方',
};

export function fixedItems(p: Project): string[] {
  const ids = new Set(p.consult.fixed);
  const extra: string[] = [];
  for (const [path, on] of Object.entries(p.locks)) {
    if (!on) continue;
    if (LOCK_MAP[path]) ids.add(LOCK_MAP[path]);
    else if (LOCK_LABEL[path]) extra.push(LOCK_LABEL[path]);
  }
  return [...FIXABLE.filter((f) => ids.has(f.id)).map((f) => f.ja), ...extra];
}

// ---------- 取得状況 ----------
export type Acq = 'set' | 'auto' | 'unset' | 'none' | 'off';
export interface AcqItem {
  label: string;
  state: Acq;
  value?: string;
}
const opt = <T extends { id: string; ja: string }>(list: T[], id?: string) => list.find((x) => x.id === id);
const refs = (v: Ref[]) => v.map((r) => r.text + (r.id ? '' : '（自由入力）')).join('、');
function state(f: Field<unknown> | undefined): Acq {
  if (!f) return 'auto';
  if (f.off) return 'off';
  if (f.m === 'set') return f.v === undefined || f.v === '' || (Array.isArray(f.v) && !f.v.length) ? 'auto' : 'set';
  if (f.m === 'inherit') return 'auto';
  return f.m as Acq;
}
const keyText = (k: { tonic?: string; mode: string }) => `${k.tonic ? k.tonic + ' ' : ''}${opt(MODES, k.mode)?.ja || k.mode}`;

export function acquisition(p: Project): AcqItem[] {
  const g = p.global;
  const it = (label: string, f: Field<any>, show: (v: any) => string): AcqItem => {
    const s = state(f);
    return { label, state: s, value: s === 'set' || s === 'off' ? show(f.v) : undefined };
  };
  const list: AcqItem[] = [
    { label: '楽曲名', state: g.title.trim() ? 'set' : 'auto', value: g.title.trim() || undefined },
    it('用途', g.purpose, refs),
    it('感情・印象', g.emotions, refs),
    it('情景', g.scene, refs),
    it('世界観', g.world, refs),
    it('使用場面', g.usage, refs),
    it('キャラクター表現', g.character, refs),
    it('ジャンル', g.genres, refs),
    it('典型的な編成', g.ensembleRefs, refs),
    { label: '楽器編成・役割', state: p.tracks.length ? 'set' : 'auto', value: p.tracks.length ? `${p.tracks.length}トラック` : undefined },
    { label: '楽曲構成', state: 'set', value: `${p.sections.length}区間（${TEMPLATES.find((t) => t.id === g.structureTemplate)?.ja || '自由'}）` },
    it('テンポの感覚', g.tempoFeel, (v) => opt(TEMPO_FEELS, v)?.ja || v),
    it('BPM', g.bpm, (v) => `${v}`),
    it('拍子', g.meter, (v) => v),
    it('調性・旋法', g.key, keyText),
    it('コード進行', g.harmony, (v) => v),
    it('和声（理論）', g.harmonyRefs, refs),
    it('音階・旋法（理論）', g.scales, refs),
    it('転調', g.modulation, (v) => (v === 'final_up' ? '最後の区間で上へ転調' : v)),
    it('旋律の特徴', g.melody, refs),
    it('リズム', g.rhythm, refs),
    it('アーティキュレーション', g.articulation, refs),
    it('ダイナミクス', g.dynamics, refs),
    it('演奏技法（全体）', g.techniques, refs),
    it('構成・編曲理論', g.form, refs),
    it('楽曲時間', g.duration, (v) => fmt(v)),
    it('ループ', g.loop.type, (v) => opt(LOOP_TYPES, v)?.ja || v),
    it('イントロ', g.intro, (v) => opt(INTRO_TYPES, v)?.ja || v),
    it('終わり方', g.ending, (v) => opt(ENDING_TYPES, v)?.ja || v),
    it('歌声', g.vocal.type, (v) => opt(VOCAL_TYPES, v)?.ja || v),
    { label: '歌詞', state: g.vocal.lyrics.trim() || p.sections.some((s) => (s.lyrics || '').trim()) ? 'set' : 'auto', value: g.vocal.lyrics.trim() || p.sections.some((s) => s.lyrics?.trim()) ? '入力あり' : undefined },
    it('音響表現', g.production, refs),
    { label: '除外要素', state: g.exclusions.length ? 'set' : 'auto', value: g.exclusions.length ? refs(g.exclusions) : undefined },
    { label: '自由設定', state: g.free.trim() ? 'set' : 'auto', value: g.free.trim() || undefined },
  ];
  return list;
}
export const ACQ_LABEL: Record<Acq, string> = { set: '指定あり', auto: 'おまかせ', unset: '指定なし', none: 'なし', off: '無効化中' };

// ---------- 区間の実効値 ----------
type Src = '区間で指定' | '全体から継承' | 'おまかせ' | '指定なし';
export interface EffValue {
  label: string;
  value: string;
  src: Src;
}
function eff<T>(sec: Field<T>, glob: Field<T> | undefined, show: (v: T) => string, label: string): EffValue | null {
  if (sec && sec.m !== 'inherit' && !sec.off) {
    if (sec.m === 'set' && sec.v !== undefined && sec.v !== '' && !(Array.isArray(sec.v) && !sec.v.length)) return { label, value: show(sec.v), src: '区間で指定' };
    if (sec.m === 'unset') return null;
  }
  if (glob && isSet(glob)) return { label, value: show(glob.v as T), src: '全体から継承' };
  return null;
}
export function sectionEffective(p: Project, s: Section): EffValue[] {
  const g = p.global;
  const out: (EffValue | null)[] = [
    eff(s.s.bpm, g.bpm, (v) => `${v} BPM`, 'BPM'),
    eff(s.s.tempoFeel as Field<string>, g.tempoFeel as Field<string>, (v) => opt(TEMPO_FEELS, v)?.ja || v, 'テンポ感'),
    eff(s.s.meter, g.meter, (v) => v, '拍子'),
    eff(s.s.key, g.key, keyText, '調性・旋法'),
    eff(s.s.chords, g.harmony, (v) => v, 'コード進行'),
    eff(s.s.emotions, g.emotions, refs, '感情・印象'),
    eff(s.s.dynamics, undefined, (v) => opt(DYNAMICS, v)?.ja || v, '強弱'),
    eff(s.s.techniques, g.techniques, refs, '演奏技法'),
    eff(s.s.production, g.production, refs, '音響表現'),
    eff(s.s.vocal as Field<string>, undefined, (v) => ({ on: '歌声あり', off: '歌声なし', choir: '合唱を加える' })[v as 'on'] || v, '歌声'),
    eff(s.s.free, undefined, (v) => v, '自由設定'),
  ];
  return out.filter(Boolean) as EffValue[];
}

const settingsText = (st?: { technique?: Ref[]; range?: string; dynamics?: string; density?: string; rhythm?: string; free?: string }) => {
  if (!st) return '';
  const b: string[] = [];
  if (st.technique?.length) b.push(`技法：${refs(st.technique)}`);
  if (st.range) b.push(`音域：${opt(RANGES, st.range)?.ja || st.range}`);
  if (st.dynamics) b.push(`強弱：${opt(DYNAMICS, st.dynamics)?.ja || st.dynamics}`);
  if (st.density) b.push(`密度：${opt(DENSITIES, st.density)?.ja || st.density}`);
  if (st.rhythm) b.push(`リズム：${st.rhythm}`);
  if (st.free) b.push(st.free);
  return b.join('／');
};

// ---------- 指示書の組み立て ----------
export interface ConsultResult {
  text: string;
  chars: number;
  json?: string;
}

export function buildConsult(kb: KB, p: Project): ConsultResult {
  const c = p.consult;
  const g = p.global;
  const svc = SERVICES.find((s) => s.id === c.service) || SERVICES[0];
  const tp = computeTime(p);
  const L: string[] = [];
  const H = (n: number, t: string) => L.push('', `## ${n}. ${t}`);
  const line = (k: string, v?: string | null) => v && L.push(`- ${k}：${v}`);
  const acq = acquisition(p);
  const V = (label: string) => acq.find((a) => a.label === label);

  L.push(`# 音楽アレンジ相談：${g.title.trim() || p.name}`);
  L.push('', 'この文書は、楽曲設計ツール「音楽プロンプト工房」で作成した楽曲設計と、相談内容をまとめた指示書です。以下に基づいて回答してください。');

  H(1, 'あなたの役割');
  L.push('あなたは作曲・編曲のアドバイザーです。利用者（作曲家・楽曲設計者）の楽曲設計を読み、音楽的な整合性の確認、編曲・改善の提案、音楽生成AI向けプロンプトの最適化を行ってください。実際の演奏・生成は音楽生成AI（下記の対象サービス）が行います。');

  H(2, '制作目的');
  line('楽曲名', g.title.trim() || null);
  line('用途', V('用途')?.value);
  line('伝えたい感情・印象', V('感情・印象')?.value ? `${V('感情・印象')!.value}（先頭が主、2番目以降は副）` : null);
  line('情景', V('情景')?.value);
  line('世界観', V('世界観')?.value);
  line('使用場面', V('使用場面')?.value);
  line('キャラクター表現', V('キャラクター表現')?.value);
  if (!['用途', '感情・印象', '情景', '世界観', '使用場面', 'キャラクター表現'].some((k) => V(k)?.value)) L.push('- （目的・印象は未指定。設計の内容から推測する場合は推測であると明記してください）');

  H(3, '対象サービス');
  L.push(`- ${svc.name}：${svc.status}`);
  const limits = Object.entries(svc.limits).map(([k, v]) => `${k} ${p.output.limits[`${svc.id}.${k}`] ?? v.value}字（${p.output.limits[`${svc.id}.${k}`] != null ? '利用者が設定した値' : v.note}）`);
  if (limits.length) L.push(`- 文字数の目安：${limits.join('／')}`);
  if (svc.id === 'suno') L.push('- 入力欄：楽曲タイトル／Styles／Lyrics（構成タグを含む）／Exclude Styles。インスト時に Lyrics を空欄にするか構成タグのみにするかは、両立の可否が公式に確認されていません。');
  L.push('- 上記の仕様は 2026-12-20 時点の調査データに基づくもので、未確認の点を含みます。生成AIが指示に従うことは保証されません。');

  H(4, '利用者の楽曲設計（全体）');
  line('ジャンル', V('ジャンル')?.value);
  line('典型的な編成', V('典型的な編成')?.value);
  line('テンポ', [V('テンポの感覚')?.value, V('BPM')?.value && `${V('BPM')!.value} BPM`].filter(Boolean).join('・') || null);
  line('拍子', V('拍子')?.value);
  line('調性・旋法', V('調性・旋法')?.value);
  line('楽曲構成のひな形', V('楽曲構成')?.value);
  const auto = acq.filter((a) => a.state === 'auto').map((a) => a.label);
  const unset = acq.filter((a) => a.state === 'unset').map((a) => a.label);
  const none = acq.filter((a) => a.state === 'none').map((a) => a.label);
  const off = acq.filter((a) => a.state === 'off').map((a) => a.label);
  if (auto.length) L.push(`- おまかせ（未決定。あなたが提案してよい）：${auto.join('、')}`);
  if (unset.length) L.push(`- 指定なし（利用者があえて指定していない。プロンプトでも触れない方針）：${unset.join('、')}`);
  if (none.length) L.push(`- なし（使わないと決めている）：${none.join('、')}`);
  if (off.length) L.push(`- 一時的に無効化している設定（今回は使わない）：${off.join('、')}`);

  H(5, '楽器編成と役割');
  if (!p.tracks.length) L.push('- 楽器は未選択（おまかせ）。');
  for (const t of p.tracks) {
    const st = settingsText(t.settings);
    L.push(`- ${t.instrument.text}${t.instrument.id ? '' : '（自由入力）'}：基本の役割＝${roleOpt(t.role).ja}${st ? `／${st}` : ''}`);
  }

  H(6, '区間ごとの楽曲構成（継承・上書きを反映した実効値）');
  L.push('「区間で指定」はその区間だけの設定、「全体から継承」は全体設定をそのまま使っている値です。');
  p.sections.forEach((s, i) => {
    const t = tp.sections[i];
    const tag = sectionTag(s, i, p.sections.length, g.structureTemplate);
    const energy = isSet(s.s.energy) ? s.s.energy.v : null;
    const ens = isSet(s.s.ensemble) ? opt(ENSEMBLE_SIZES, s.s.ensemble.v)?.ja : null;
    L.push('', `### ${i + 1}. ${s.name}（構成タグ：${tag}${t?.sec ? `／約${fmt(t.sec)}・${t.basis}` : ''}）`);
    if (energy) L.push(`- 盛り上がり：${energy}/5（${ENERGY_LABELS[energy]}）`);
    if (ens) L.push(`- 編成：${ens}`);
    if (p.tracks.length) {
      const playing = playingTracks(p, s.id);
      const resting = p.tracks.filter((x) => !isPlaying(p, x.id, s.id));
      L.push(`- 演奏：${playing.length ? playing.map((x) => {
        const r = effectiveRole(p, x, s.id);
        const cs = settingsText(getCell(p, x.id, s.id).settings);
        return `${x.instrument.text}（${roleOpt(r).ja}${r !== x.role ? '・この区間で役割変更' : ''}${cs ? `／${cs}` : ''}）`;
      }).join('、') : 'なし（全楽器休止）'}`);
      if (resting.length) L.push(`- 休止：${resting.map((x) => x.instrument.text).join('、')}`);
      if (i > 0) {
        const prev = p.sections[i - 1];
        const add = playing.filter((x) => !isPlaying(p, x.id, prev.id)).map((x) => x.instrument.text);
        const rem = p.tracks.filter((x) => isPlaying(p, x.id, prev.id) && !isPlaying(p, x.id, s.id)).map((x) => x.instrument.text);
        const prevLead = p.tracks.filter((x) => isPlaying(p, x.id, prev.id) && effectiveRole(p, x, prev.id) === 'lead').map((x) => x.id).join();
        const curLead = playing.filter((x) => effectiveRole(p, x, s.id) === 'lead');
        if (add.length) L.push(`- 前の区間から加わる：${add.join('、')}`);
        if (rem.length) L.push(`- 前の区間から抜ける：${rem.join('、')}`);
        if (curLead.length && curLead.map((x) => x.id).join() !== prevLead) L.push(`- 主旋律の担当が交代：${curLead.map((x) => x.instrument.text).join('・')}`);
      }
    }
    for (const e of sectionEffective(p, s)) L.push(`- ${e.label}：${e.value}（${e.src}）`);
    if (s.lyrics?.trim() && g.vocal.type.v === 'lyrics') L.push(`- この区間の歌詞：あり（9章に記載）`);
    if (i < p.sections.length - 1 && s.transition.m === 'set' && !s.transition.off && s.transition.v && s.transition.v !== 'auto') L.push(`- 次の区間への接続：${opt(TRANSITIONS, s.transition.v)?.ja}`);
  });

  H(7, '音楽理論・演奏技法');
  const theory: [string, string | undefined][] = [
    ['コード進行', V('コード進行')?.value],
    ['和声（理論）', V('和声（理論）')?.value],
    ['音階・旋法（理論）', V('音階・旋法（理論）')?.value],
    ['転調', g.modulation.m === 'none' ? '転調なし' : V('転調')?.value],
    ['旋律の特徴', V('旋律の特徴')?.value],
    ['リズム', V('リズム')?.value],
    ['アーティキュレーション', V('アーティキュレーション')?.value],
    ['ダイナミクス', V('ダイナミクス')?.value],
    ['演奏技法（全体）', V('演奏技法（全体）')?.value],
    ['構成・編曲理論', V('構成・編曲理論')?.value],
  ];
  const tl = theory.filter(([, v]) => v);
  if (tl.length) tl.forEach(([k, v]) => line(k, v));
  else L.push('- 理論・技法の指定なし（おまかせ）。');

  H(8, '楽曲時間・ループ設定');
  line('楽曲の長さ', V('楽曲時間')?.value || 'おまかせ');
  if (tp.sum != null) L.push(`- 区間の合計（概算）：約${fmt(tp.sum)}（BPM・拍子・小節数からの設計上の概算）`);
  const lt = isSet(g.loop.type) ? g.loop.type.v : null;
  if (lt) L.push(`- ループ：${opt(LOOP_TYPES, lt)?.ja}${lt === 'range' ? `（${p.sections.find((s) => s.id === g.loop.start)?.name || '?'}〜${p.sections.find((s) => s.id === g.loop.end)?.name || '?'}）` : ''}`);
  line('イントロ', V('イントロ')?.value);
  line('終わり方', V('終わり方')?.value);

  H(9, '歌声・歌詞・音響設定');
  const vt = isSet(g.vocal.type) ? g.vocal.type.v : null;
  line('歌声', vt ? opt(VOCAL_TYPES, vt)?.ja : 'おまかせ');
  if (vt && vt !== 'instrumental') {
    line('声質', isSet(g.vocal.voice) ? opt(VOICE_QUALITIES, g.vocal.voice.v)?.ja || g.vocal.voice.v : null);
    line('性別', isSet(g.vocal.gender) ? ({ female: '女性', male: '男性', mixed: '男女' } as const)[g.vocal.gender.v] : null);
    line('声域', isSet(g.vocal.range) ? opt(VOICE_RANGES, g.vocal.range.v)?.ja : null);
    line('人数', isSet(g.vocal.ensemble) ? opt(VOCAL_ENSEMBLES, g.vocal.ensemble.v)?.ja : null);
    line('歌唱技法', isSet(g.vocal.techniques) ? refs(g.vocal.techniques.v) : null);
    line('歌詞の言語', isSet(g.vocal.language) ? opt(LYRIC_LANGS, g.vocal.language.v)?.ja || g.vocal.language.v : null);
  }
  const secLyrics = p.sections.filter((s) => s.lyrics?.trim());
  if (vt === 'lyrics' && (g.vocal.lyrics.trim() || secLyrics.length)) {
    L.push('- 歌詞（原文。翻訳・改変しないでください）：', '```');
    if (g.vocal.lyrics.trim()) L.push(g.vocal.lyrics.trim());
    for (const s of secLyrics) L.push(`[${s.name}]`, s.lyrics!.trim());
    L.push('```');
  }
  line('音響表現', V('音響表現')?.value);
  line('除外したい要素', V('除外要素')?.value);
  if (g.free.trim()) L.push(`- 自由設定（利用者の原文）：${g.free.trim()}`);

  if (c.references.some((r) => r.title.trim() || r.artist.trim() || r.note.trim() || r.url.trim())) {
    H(10, '参考楽曲情報');
    L.push('以下は利用者が参考にしたい楽曲です。');
    c.references.forEach((r, i) => {
      if (!(r.title.trim() || r.artist.trim() || r.note.trim() || r.url.trim())) return;
      L.push('', `### 参考${i + 1}：${r.title.trim() || '（曲名未記入）'}${r.artist.trim() ? ` ／ ${r.artist.trim()}` : ''}`);
      line('参考URL', r.url.trim() || null);
      line('参考にしたい時間帯・区間', r.range.trim() || null);
      line('参考にしたい要素', r.elements.length ? r.elements.map((e) => opt(REF_ELEMENTS, e)?.ja || e).join('、') : null);
      line('利用者の説明', r.note.trim() || null);
    });
    L.push(
      '',
      '参考楽曲の扱い：',
      '- あなたが参考楽曲の音源やURLの内容を実際に確認できない場合は、確認したと主張しないでください。利用者の説明と、あなたが確認できる一般的な資料に基づいて提案し、推測を含む部分はそう明記してください。',
      '- 目的は既存楽曲の再現ではなく、一般化された音楽的特徴（編成・音色の方向・テンポ感・リズムの型・和声の性格・構成の流れなど）を取り入れたオリジナル楽曲の制作です。旋律・歌詞・特徴的なフレーズを複製しないでください。',
      '- 音楽生成AI向けのプロンプトには、実在のアーティスト名・曲名を入れず、一般的な特徴の言葉に置き換えてください（拒否されるサービスがあるとの報告があります）。',
    );
  }

  H(11, '変更許可範囲');
  const scope = SCOPES.find((s) => s.id === c.scope) || SCOPES[1];
  L.push(`**${scope.ja}**：${scope.instruction}`);
  const fx = fixedItems(p);
  if (fx.length) L.push('', `次の項目は固定（変更禁止）です。どの許可範囲でも変更しないでください：${fx.join('、')}`);
  L.push('', '変更が必要だと判断した場合も、無断で変更せず、理由と代替案を示してください。利用者が明示した希望（指定済みの項目・追加要望）を優先してください。');

  H(12, '相談目的');
  const purposes = c.purposes.map((id) => opt(PURPOSES_C, id)?.ja).filter(Boolean) as string[];
  if (c.otherPurpose.trim()) purposes.push(`その他：${c.otherPurpose.trim()}`);
  if (purposes.length) purposes.forEach((x) => L.push(`- ${x}`));
  else L.push('- 楽曲設計全体の確認と、対象サービス向けプロンプトの最適化');

  if (c.request.trim()) {
    H(13, '追加要望・生成結果のフィードバック');
    L.push('利用者の言葉（原文）：', '```', c.request.trim(), '```');
    if (c.purposes.includes('feedback')) L.push('生成結果への不満が含まれる場合は、原因として考えられる設計上・プロンプト上の要因を挙げ、次に試す修正を1つずつ優先順位付きで示してください。');
  }

  const conflicts = checkConflicts(kb, p).filter((x) => !p.acks[x.key] && x.level !== 'info');
  if (conflicts.length) {
    L.push('', '（参考）ツールが検出した注意点：', ...conflicts.slice(0, 8).map((x) => `- ${x.level === 'error' ? '【要確認】' : '【注意】'}${x.msg}`));
  }

  H(14, '出力要件');
  const lang = c.promptLang === 'en' ? '英語' : c.promptLang === 'ja' ? '日本語' : '英語と日本語の両方';
  L.push(
    '次の順で、日本語で回答してください（プロンプト本体は指定の言語）。',
    '1. 現在の楽曲設計の評価（良い点と課題）',
    '2. 音楽的な矛盾や改善点',
    '3. 改善案とその理由',
    '4. 変更した項目の一覧（変更前 → 変更後、理由）。変更しなかった場合はその旨',
    '5. 調整後の楽曲設計（区間ごとの楽器・役割・テンポ・盛り上がりが分かる形）',
    `6. ${svc.name}向けの最適化済みプロンプト（${lang}）。対象サービスの入力欄ごとに分け、文字数の目安を守ってください`,
    '7. 必要に応じて、歌詞欄・構成タグ・除外指定（歌詞は利用者の原文を保つ）',
    '8. 日本語によるプロンプトの解説（専門用語には初心者向けの説明を添える）',
    '9. 未確認事項や生成AIの制約（再現が保証されない点）',
    '',
    '回答の注意：',
    '- 音楽的な提案（あなたの判断）と、確認済みの事実（仕様・理論の定説）を区別して書いてください。',
    '- 音楽と感情の対応は傾向であり、断定しないでください。',
    '- 英語のプロンプトが日本語より必ず優れているとは限りません。言語の選択は利用者の指定に従ってください。',
    '- 利用者が後で音楽プロンプト工房に反映しやすいよう、変更点は項目名を明確にしてください。',
  );

  if (c.attachDirect) {
    const out = generate(kb, p)(c.service, 'service');
    L.push('', '## 付録A. 現在のツール出力（ルールベースで変換したプロンプト）', '改善の出発点として参照してください。');
    for (const f of out.fields) {
      if (f.key === 'settings') continue;
      L.push('', `【${f.label}】`, '```', f.text || '（空欄）', '```');
    }
  }
  let json: string | undefined;
  if (c.attachJson) {
    json = exportProject(p);
    L.push('', '## 付録B. 楽曲設計データ（JSON）', '音楽プロンプト工房の保存形式です。調整後の設計をJSONで返す場合は、この構造（format・version・各フィールド名）を保ち、存在しないフィールドを追加しないでください。', '```json', json, '```');
  }
  const text = L.join('\n').replace(/\n{3,}/g, '\n\n');
  return { text, chars: [...text].length, json };
}
