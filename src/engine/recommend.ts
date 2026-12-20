// おすすめ音楽設計（ルールベース）。統合DBのプリセット・感情の実現方法・関連関係から
// 方向性の異なる設計案を原則3つ提示する。AIによるリアルタイム生成ではない。
import type { KB, KBItem } from '../data/kb';
import { jaName, enName } from '../data/kb';
import type { Project, Ref, Role, KeySpec, TempoFeel } from '../model/types';
import { parseDesignText, type ParsedDesign } from './parse';
import { tempoFeelFromBpm, TEMPLATES } from '../data/vocab';
import { isSet, isAuto, F } from '../model/defaults';
import { addTrack, applyTemplate } from '../model/ops';

export interface Proposal {
  key: string;
  title: string;
  plain: string;
  family: string;
  instruments: { ref: Ref; role: Role }[];
  genres: Ref[];
  bpm?: number;
  tempoFeel?: TempoFeel;
  meter?: string;
  key_?: KeySpec;
  theory: string[];
  techniques: Ref[];
  structureTemplate?: string;
  structureText?: string;
  reasons: string[];
  evidence: { type: string[]; certainty?: string | null; sources: string[] };
  cautions: string[];
  origin: { kind: 'preset' | 'emotion_method'; id: string };
  score: number;
}

/** アプリ側の対応表（設計判断・未検証）：場面・世界観・感情 → 関連の深いプリセット */
export const DESIGN_MAP: Record<string, string[]> = {
  'SCN-020': ['PRE-010'], 'SCN-021': ['PRE-011'], 'SCN-022': ['PRE-011'], 'SCN-023': ['PRE-017'], 'SCN-024': ['PRE-012'],
  'SCN-025': ['PRE-013'], 'SCN-012': ['PRE-005'], 'SCN-005': ['PRE-005'], 'SCN-015': ['PRE-006'], 'SCN-014': ['PRE-007'],
  'SCN-030': ['PRE-007'], 'SCN-010': ['PRE-004'], 'SCN-011': ['PRE-005'], 'SCN-007': ['PRE-015'], 'SCN-008': ['PRE-001'],
  'SCN-009': ['PRE-022'], 'SCN-006': ['PRE-014'], 'SCN-027': ['PRE-009'], 'SCN-029': ['PRE-018'], 'SCN-019': ['PRE-013'],
  'SCN-032': ['PRE-005'], 'SCN-003': ['PRE-021'], 'SCN-026': ['PRE-012'], 'SCN-001': ['PRE-004'], 'SCN-002': ['PRE-001'],
  'WLD-020': ['PRE-023', 'PRE-003'], 'WLD-016': ['PRE-024', 'PRE-019'], 'WLD-011': ['PRE-006'], 'WLD-017': ['PRE-004', 'PRE-011'],
  'WLD-018': ['PRE-008'], 'WLD-022': ['PRE-007'], 'WLD-028': ['PRE-024'], 'WLD-024': ['PRE-022'], 'WLD-026': ['PRE-013'],
  'WLD-013': ['PRE-021'], 'WLD-015': ['PRE-009'], 'WLD-004': ['PRE-006'], 'WLD-003': ['PRE-001'],
  'EMO-004': ['PRE-005', 'PRE-006'], 'EMO-010': ['PRE-006'], 'EMO-011': ['PRE-006', 'PRE-024'], 'EMO-013': ['PRE-011', 'PRE-021'],
  'EMO-015': ['PRE-009'], 'EMO-017': ['PRE-012', 'PRE-008'], 'EMO-019': ['PRE-010'], 'EMO-020': ['PRE-013'],
  'EMO-026': ['PRE-018', 'PRE-017'], 'EMO-028': ['PRE-001'], 'EMO-003': ['PRE-015'], 'EMO-001': ['PRE-004', 'PRE-005'],
  'EMO-002': ['PRE-005'], 'EMO-005': ['PRE-014'],
  'CHR-014': ['PRE-019'], 'CHR-013': ['PRE-006'], 'CHR-015': ['PRE-007'], 'CHR-016': ['PRE-008'], 'CHR-010': ['PRE-021'],
  'CHR-017': ['PRE-004'], 'CHR-007': ['PRE-009'],
};

const STRUCT_MAP: [RegExp, string][] = [
  [/A-B-A|ABA/, 'aba'],
  [/序破急|主題提示→展開|静→拡大|静→強|ビルド→解放|段階激化/, 'arc'],
  [/ループ/, 'loop'],
];

function family(pd: ParsedDesign, text: string): string {
  const ids = pd.instruments.map((i) => i.ref.id || i.ref.text);
  const has = (re: RegExp) => re.test(text) || ids.some((i) => re.test(i));
  if (has(/箏|尺八|三味線|陰旋法|民族|和風|二胡|シタール|ウード/)) return 'ethnic';
  if (has(/シンセ|INS-09[1-4]|電子|EDM/)) return 'electronic';
  if (has(/合唱|INS-096/)) return 'choir';
  if (has(/ギター|ドラム|ロック|INS-009|INS-067/)) return 'band';
  if (has(/ホルン|管弦楽|オーケストラ|太鼓|INS-062/)) return 'orchestra';
  if (has(/チェロ|ヴァイオリン|弦/)) return 'strings';
  if (has(/ピアノ|INS-083|オルゴール/)) return 'piano';
  if (has(/フルート|クラリネット|ファゴット|木管|ハープ/)) return 'woodwind';
  return 'other';
}
export const FAMILY_LABEL: Record<string, string> = {
  ethnic: '民族楽器中心', electronic: '電子音中心', choir: '合唱中心', band: 'バンド中心', orchestra: '管弦楽中心',
  strings: '弦楽器中心', piano: 'ピアノ中心', woodwind: '木管・ハープ中心', other: 'その他',
};

function tokens(it: KBItem): string[] {
  return it.name_ja.split(/[・／/]/).map((s) => s.replace(/[（(].*$/, '').trim()).filter((s) => s.length >= 2);
}
const refIds = (f: any): string[] => (isSet(f) ? (f.v as Ref[]).map((r) => r.id).filter(Boolean) as string[] : []);

export function collectQuery(kb: KB, p: Project) {
  const g = p.global;
  const ids = [...refIds(g.emotions), ...refIds(g.scene), ...refIds(g.world), ...refIds(g.usage), ...refIds(g.character)];
  return { emotionIds: refIds(g.emotions), allIds: ids, genreIds: refIds(g.genres), trackIns: p.tracks.map((t) => t.instrument.id).filter(Boolean) as string[] };
}

function fromParsed(kb: KB, base: Omit<Proposal, 'instruments' | 'genres' | 'bpm' | 'tempoFeel' | 'meter' | 'key_' | 'theory' | 'techniques' | 'structureTemplate' | 'structureText' | 'family'>, text: string): Proposal {
  const pd = parseDesignText(kb, text);
  let st: string | undefined;
  for (const [re, id] of STRUCT_MAP) if (pd.structure && re.test(pd.structure)) {
    st = id;
    break;
  }
  const theory = [...pd.modeWords.map((m) => `旋法・調: ${m}`), ...(pd.meter ? [`拍子: ${pd.meter}`] : []), ...pd.notes];
  if (/vi-IV-I-V|i-IV|maj7|半音|ジャズ和声|クラスター|不協和|ドローン/.test(text)) {
    for (const m of text.match(/vi-IV-I-V的循環|i-IV|maj7|半音階?|ジャズ和声|クラスター|不協和|低?ドローン/g) || []) theory.push(m);
  }
  return {
    ...base,
    family: family(pd, text),
    instruments: pd.instruments,
    genres: pd.genres,
    bpm: pd.bpm,
    tempoFeel: pd.bpm ? tempoFeelFromBpm(pd.bpm) : undefined,
    meter: pd.meter,
    key_: pd.key,
    theory,
    techniques: pd.techniques,
    structureTemplate: st,
    structureText: pd.structure,
  };
}

export function presetProposal(kb: KB, pre: KBItem, score = 1, reasons: string[] = ['プリセットを選択']): Proposal {
  return fromParsed(
    kb,
    {
      key: pre.id,
      title: jaName(pre),
      plain: pre.plain || '',
      reasons,
      evidence: { type: pre.evidence_type || [], certainty: pre.certainty, sources: pre.source_ids },
      cautions: pre.cautions || [],
      origin: { kind: 'preset', id: pre.id },
      score,
    },
    pre.definition || '',
  );
}

export function recommend(kb: KB, p: Project, max = 3): { proposals: Proposal[]; message?: string } {
  const q = collectQuery(kb, p);
  if (!q.allIds.length && !q.genreIds.length && !q.trackIns.length)
    return { proposals: [], message: '感情・印象、情景、世界観、使用場面、キャラクター、ジャンル、楽器のいずれかを1つ以上選ぶと、設計案を提案できます。' };
  const cands: Proposal[] = [];
  for (const pre of kb.presets) {
    let score = 0;
    const reasons: string[] = [];
    const text = `${pre.name_ja} ${pre.plain} ${pre.definition}`;
    for (const id of q.allIds) {
      const it = kb.byId.get(id);
      if (!it) continue;
      const hit = tokens(it).find((t) => text.includes(t));
      if (hit) {
        score += it.item_type === 'emotion' ? 4 : 3;
        reasons.push(`「${jaName(it)}」の語「${hit}」がプリセット記述に含まれる`);
      }
      if (DESIGN_MAP[id]?.includes(pre.id)) {
        score += 5;
        reasons.push(`「${jaName(it)}」とアプリの対応表で関連付け（設計判断）`);
      }
      const rel = (kb.relIndex.get(pre.id) || []).find((r) => r.from_id === id || r.to_id === id);
      if (rel) {
        score += 2;
        reasons.push(`統合DBの関連関係（${rel.relation_type}）`);
      }
    }
    const pd = parseDesignText(kb, pre.definition || '');
    for (const gid of q.genreIds) if (pd.genres.some((g) => g.id === gid)) {
      score += 2;
      reasons.push('選択ジャンルと一致');
    }
    const insHit = pd.instruments.filter((i) => i.ref.id && q.trackIns.includes(i.ref.id));
    if (insHit.length) {
      score += insHit.length;
      reasons.push(`選択済みの楽器（${insHit.map((i) => i.ref.text).join('・')}）を含む`);
    }
    if (score <= 0) continue;
    cands.push(presetProposal(kb, pre, score, reasons));
  }
  // 感情の「実現方法」（統合DB methods）も別方向の案として扱う
  q.emotionIds.forEach((eid, i) => {
    const emo = kb.byId.get(eid);
    if (!emo) return;
    (emo.methods || []).forEach((m, j) => {
      cands.push(
        fromParsed(
          kb,
          {
            key: `${eid}#${j}`,
            title: `${jaName(emo)}：${m}`,
            plain: `${emo.plain || ''}（統合DB「${jaName(emo)}」の実現方法の一つ）`,
            reasons: [`「${jaName(emo)}」の実現方法として統合DBに収録`],
            evidence: { type: emo.evidence_type || [], certainty: emo.certainty, sources: emo.source_ids },
            cautions: emo.cautions || [],
            origin: { kind: 'emotion_method', id: eid },
            score: 3 - i * 0.5 - j * 0.1,
          },
          m,
        ),
      );
    });
  });
  cands.sort((a, b) => b.score - a.score);
  const picked: Proposal[] = [];
  const fams = new Set<string>();
  for (const c of cands) {
    if (picked.length >= max) break;
    if (fams.has(c.family) && c.family !== 'other') continue;
    picked.push(c);
    fams.add(c.family);
  }
  for (const c of cands) {
    if (picked.length >= max) break;
    if (!picked.includes(c)) picked.push(c);
  }
  return {
    proposals: picked,
    message: picked.length < max ? `条件に合う設計案は${picked.length}件でした。感情や場面を追加すると候補が増えます。` : undefined,
  };
}

export interface ApplyChange {
  label: string;
  value: string;
  applied: boolean;
  why?: string;
}

/** 設計案を採用。利用者が指定済み（おまかせ以外）の項目は上書きしない。 */
export function applyProposal(p: Project, pr: Proposal, opts: { addInstruments: boolean; dryRun?: boolean }): ApplyChange[] {
  const ch: ApplyChange[] = [];
  const g = p.global;
  const setIfAuto = (label: string, field: any, value: any, text: string, assign: () => void) => {
    if (value === undefined || value === null || (Array.isArray(value) && !value.length)) return;
    if (isAuto(field)) {
      ch.push({ label, value: text, applied: true });
      if (!opts.dryRun) assign();
    } else ch.push({ label, value: text, applied: false, why: field.m === 'set' ? '指定済みのため変更しない' : field.m === 'unset' ? '「指定なし」のため変更しない' : '「なし」のため変更しない' });
  };
  setIfAuto('ジャンル', g.genres, pr.genres, pr.genres.map((x) => x.text).join('・'), () => (g.genres = F.set(pr.genres)));
  setIfAuto('BPM', g.bpm, pr.bpm, `${pr.bpm}`, () => (g.bpm = F.set(pr.bpm!)));
  setIfAuto('テンポ感', g.tempoFeel, pr.tempoFeel, pr.tempoFeel || '', () => (g.tempoFeel = F.set(pr.tempoFeel!)));
  setIfAuto('拍子', g.meter, pr.meter, pr.meter || '', () => (g.meter = F.set(pr.meter!)));
  setIfAuto('調性・旋法', g.key, pr.key_, pr.key_?.mode || '', () => (g.key = F.set(pr.key_!)));
  setIfAuto('演奏技法', g.techniques, pr.techniques, pr.techniques.map((x) => x.text).join('・'), () => (g.techniques = F.set(pr.techniques)));
  if (pr.structureTemplate) {
    const t = TEMPLATES.find((x) => x.id === pr.structureTemplate);
    const untouched = p.global.structureTemplate === 'single' && p.sections.length === 1;
    ch.push({ label: '楽曲構成テンプレート', value: t?.ja || '', applied: untouched, why: untouched ? undefined : '構成を編集済みのため変更しない（構成画面で手動適用可）' });
    if (untouched && !opts.dryRun) applyTemplate(p, pr.structureTemplate);
  }
  const have = new Set(p.tracks.map((t) => t.instrument.id || t.instrument.text));
  for (const ins of pr.instruments) {
    const k = ins.ref.id || ins.ref.text;
    if (have.has(k)) {
      ch.push({ label: '楽器', value: ins.ref.text, applied: false, why: 'すでに編成にある' });
      continue;
    }
    ch.push({ label: '楽器', value: `${ins.ref.text}（${ins.role}）`, applied: opts.addInstruments, why: opts.addInstruments ? undefined : '楽器の追加を選んでいない' });
    if (opts.addInstruments && !opts.dryRun) {
      const hasLead = p.tracks.some((t) => t.role === 'lead');
      addTrack(p, ins.ref, ins.role === 'lead' && hasLead ? 'counter' : ins.role);
    }
  }
  return ch;
}

export { enName };
