// 統合知識DBの読み込み・正規化・検索。元データは改変せず、参照用の索引を作る。
export interface KBItem {
  id: string;
  item_type: string;
  name_ja: string;
  name_en?: string | null;
  display_name_ja?: string | null;
  term_ja?: string | null;
  prompt_term_en?: string | null;
  aliases?: string[];
  category?: string | null;
  subcategory?: string | null;
  plain?: string | null;
  plain_source?: string | null;
  definition?: string | null;
  features?: string[];
  effects?: string[];
  uses?: string[];
  genres?: string[];
  compatible?: string[];
  cautions?: string[];
  methods?: string[];
  techniques?: string[];
  roles?: string[];
  range?: string | null;
  origin_region?: string | null;
  cultural_background?: string | null;
  prompt_ja_list?: string[];
  prompt_en_list?: string[];
  related_ids: string[];
  category_refs?: string[];
  source_ids: string[];
  source_id_complemented?: boolean;
  evidence_type?: string[];
  certainty?: string | null;
  mode_levels: string[];
  ai_verified: false;
}

export interface Relation {
  from_id: string;
  to_id: string;
  relation_type: string;
  basis: string;
  confidence: string;
}
export interface SourceEntry {
  id: string;
  method: string;
  text: string;
  urls: string[];
}
export interface Rule {
  id: string;
  wish_ja: string;
  methods: (string | { description: string; related_item_ids: string[] })[];
  differences_and_selection?: string;
  prompt_candidates_en?: string[];
  related_item_ids?: string[];
  source_dr: string;
  source_ids?: string[];
  evidence_type?: string[];
}

export interface KB {
  items: KBItem[];
  byId: Map<string, KBItem>;
  byType: Record<string, KBItem[]>;
  relations: Relation[];
  relIndex: Map<string, Relation[]>;
  taxonomy: Record<string, Record<string, string[]>>;
  duplicates: { field: string; normalized: string; ids: string[] }[];
  rules: Rule[];
  presets: KBItem[];
  sources: Map<string, SourceEntry>;
  services: any;
  audio: any;
  validation: any;
  meta: any;
}

export const TYPE_LABEL: Record<string, string> = {
  theory: '音楽理論',
  instrument: '楽器',
  genre: 'ジャンル',
  technique: '演奏技法',
  ensemble: '楽器編成',
  non_western_theory: '非西洋音楽理論',
  emotion: '感情・印象',
  scene: '使用場面',
  character: 'キャラクター表現',
  world: '世界観・情景',
  preset: '音楽設計プリセット',
};

export const THEORY_CAT_LABEL: Record<string, string> = {
  A: '音階・和声',
  B: 'リズム・テンポ',
  C: '旋律',
  D: '楽曲構成',
  E: '編曲・管弦楽法',
  F: '演奏表現',
  G: '音響・音楽制作',
};

export const SOURCE_METHOD_LABEL: Record<string, string> = {
  official_page_live_verified: '公式ページ実表示で確認',
  page_body_opened: 'ページ本文を確認',
  search_index_only: '検索結果のみ（本文未確認）',
  unconfirmed_method: '確認方法未記録',
};

export const PLAIN_SOURCE_LABEL: Record<string, string> = {
  existing: '調査データ既存の説明',
  newly_written_paraphrase_from_existing_definition_or_features: '統合時に既存の定義・特徴から言い換えて作成した説明',
  unconfirmed_missing: '欠損・未確認',
};

/** 感覚語辞書（アプリ側の設計。検索語を統合DBの印象語へ展開する） */
export const SENSE_WORDS: Record<string, string[]> = {
  キラキラ: ['輝き', '魔法', '華やか', '清らか', 'きらめき', '華麗'],
  きらきら: ['輝き', '魔法', '華やか', '清らか', '華麗'],
  透明感: ['清らか', '清涼', '静謐', '夢幻', '天上', '幽玄'],
  重厚: ['重厚', '荘厳', '深い', '威厳'],
  素朴: ['素朴', '牧歌', '民謡', '田園', 'のんびり'],
  温かい: ['温かさ', '温もり', '温厚', '包容', '親密'],
  あたたかい: ['温かさ', '温もり', '温厚', '包容'],
  神秘: ['神秘', '幽玄', '瞑想', '夢幻', '天上', '浮遊'],
  幻想: ['夢幻', '神秘', '浮遊', '魔法'],
  和風: ['禅', '雅', '粋', '祭り', '日本', '静謐'],
  哀愁: ['哀愁', '切ない', '郷愁', '哀悼', '黄昏'],
  切ない: ['切ない', '切なさ', '哀愁', '郷愁'],
  力強い: ['力強い', '勇壮', '凱旋', '劇的', '推進'],
  かっこいい: ['力強い', '都会的', '劇的', '推進'],
  可愛い: ['子供', '魔法', 'のんびり', '陽気', 'ユーモア'],
  かわいい: ['子供', '魔法', 'のんびり', '陽気', 'ユーモア'],
  怖い: ['恐怖', '不穏', '怪奇'],
  神聖: ['神聖', '荘厳', '教会', '天上'],
  明るい: ['陽気', '明るく', '華やか', '祝祭', '爽快'],
  静か: ['静寂', '静謐', '瞑想', '禅'],
  優しい: ['温かさ', '包容', '柔らかい', '親密'],
  壮大: ['荘厳', '英雄', '劇的', '映画的'],
  異国: ['異国', '地中海', '高原', '大草原'],
  未来: ['未来', 'SF', '80年代'],
  懐かしい: ['郷愁', 'レトロ', '黄昏'],
};

export function norm(s: string): string {
  return (s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・／/、，,()（）]/g, '');
}

export function buildKB(raw: {
  kb: any;
  tax: any;
  rules: any;
  presets: any;
  sources: any;
  services: any;
  audio: any;
  validation?: any;
  meta?: any;
}): KB {
  const items: KBItem[] = raw.kb.items;
  const byId = new Map(items.map((i) => [i.id, i]));
  const byType: Record<string, KBItem[]> = {};
  for (const it of items) (byType[it.item_type] ||= []).push(it);
  const relIndex = new Map<string, Relation[]>();
  for (const r of raw.tax.relations as Relation[]) {
    if (!relIndex.has(r.from_id)) relIndex.set(r.from_id, []);
    if (!relIndex.has(r.to_id)) relIndex.set(r.to_id, []);
    relIndex.get(r.from_id)!.push(r);
    relIndex.get(r.to_id)!.push(r);
  }
  return {
    items,
    byId,
    byType,
    relations: raw.tax.relations,
    relIndex,
    taxonomy: raw.tax.taxonomy,
    duplicates: raw.tax.possible_duplicates,
    rules: raw.rules.rules,
    presets: raw.presets.presets,
    sources: new Map((raw.sources.sources as SourceEntry[]).map((s) => [s.id, s])),
    services: raw.services,
    audio: raw.audio,
    validation: raw.validation,
    meta: raw.meta,
  };
}

let current: KB | null = null;
export const getKB = (): KB => {
  if (!current) throw new Error('KB not loaded');
  return current;
};
export const setKB = (kb: KB) => {
  current = kb;
};

export async function loadKB(base = './data/'): Promise<KB> {
  const f = (n: string) =>
    fetch(base + n).then((r) => {
      if (!r.ok) throw new Error(`${n}: HTTP ${r.status}`);
      return r.json();
    });
  const [kb, tax, rules, presets, sources, services, audio, validation, meta] = await Promise.all([
    f('integrated_knowledge_database.json'),
    f('taxonomy_and_relations.json'),
    f('beginner_design_rules.json'),
    f('music_design_presets.json'),
    f('sources.json'),
    f('service_specs_and_conversion.json'),
    f('audio_manifest.json'),
    f('validation_summary.json').catch(() => null),
    f('data_meta.json').catch(() => null),
  ]);
  const k = buildKB({ kb, tax, rules, presets, sources, services, audio, validation, meta });
  setKB(k);
  return k;
}

// ---------- 表示・出力用ヘルパ ----------
export const jaName = (it: KBItem) => it.display_name_ja || it.name_ja;
export const enName = (it: KBItem) => {
  const e = it.prompt_term_en || it.name_en || '';
  // 「Chord progressions 例: ...」のような混在は先頭のみ
  return e.split(/\s例[:：]/)[0].trim();
};
export const promptEn = (it: KBItem) => (it.prompt_en_list && it.prompt_en_list[0]) || enName(it);
export const promptJa = (it: KBItem) => (it.prompt_ja_list && it.prompt_ja_list[0]) || jaName(it);

/** 「同上」表記の注記（原文は保持） */
export function techniquesDisplay(kb: KB, it: KBItem): string[] {
  const t = it.techniques || [];
  if (!t.includes('同上')) return t;
  const list = kb.byType.instrument;
  const idx = list.findIndex((x) => x.id === it.id);
  let prev = idx - 1;
  while (prev >= 0 && (list[prev].techniques || []).includes('同上')) prev--;
  const p = prev >= 0 ? list[prev] : null;
  return t.map((x) => (x === '同上' && p ? `同上（原データ表記。直前の${p.name_ja}の項：${(p.techniques || []).join('・')}）` : x));
}

export interface SearchOpts {
  types?: string[];
  mode?: 'easy' | 'detail' | 'expert';
}
const MODE_LEVEL = { easy: 'beginner', detail: 'detailed', expert: 'expert' } as const;

export function itemVisibleInMode(it: KBItem, mode: 'easy' | 'detail' | 'expert') {
  // mode_levels は統合時の設計判断。上位モードは下位モードの項目も表示する
  if (mode === 'expert') return true;
  if (mode === 'detail') return it.mode_levels.includes('detailed') || it.mode_levels.includes('beginner');
  return it.mode_levels.includes(MODE_LEVEL.easy);
}

export function searchItems(kb: KB, q: string, opts: SearchOpts = {}): KBItem[] {
  let pool = opts.types ? opts.types.flatMap((t) => kb.byType[t] || []) : kb.items;
  const nq = norm(q);
  if (!nq) return pool;
  const expanded = [nq];
  for (const [w, list] of Object.entries(SENSE_WORDS)) if (norm(w) === nq || nq.includes(norm(w))) expanded.push(...list.map(norm));
  const scored: [number, KBItem][] = [];
  for (const it of pool) {
    const names = [it.name_ja, it.name_en || '', it.display_name_ja || '', it.term_ja || '', it.prompt_term_en || '', ...(it.aliases || [])].map(norm);
    const sense = [...(it.effects || []), ...(it.features || []), it.plain || '', ...(it.uses || []), ...(it.genres || []), it.category || '', it.subcategory || '', ...(it.roles || [])].map(norm);
    let score = 0;
    for (const e of expanded) {
      if (names.some((n) => n === e)) score += 100;
      else if (names.some((n) => n.includes(e))) score += 50;
      if (sense.some((s) => s.includes(e))) score += e === nq ? 20 : 10;
      if (norm(it.id) === e) score += 100;
    }
    if (score > 0) scored.push([score, it]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

export function relatedOf(kb: KB, id: string): { item: KBItem; rel: Relation[] }[] {
  const it = kb.byId.get(id);
  const map = new Map<string, Relation[]>();
  for (const r of kb.relIndex.get(id) || []) {
    const other = r.from_id === id ? r.to_id : r.from_id;
    if (!map.has(other)) map.set(other, []);
    map.get(other)!.push(r);
  }
  for (const rid of it?.related_ids || []) if (!map.has(rid)) map.set(rid, []);
  const dup = kb.duplicates.find((d) => d.ids.includes(id));
  if (dup) for (const d of dup.ids) if (d !== id && !map.has(d)) map.set(d, [{ from_id: id, to_id: d, relation_type: 'possible_duplicate_or_same_concept', basis: `同名候補（${dup.field}）`, confidence: '—' }]);
  return [...map.entries()].filter(([oid]) => kb.byId.has(oid)).map(([oid, rel]) => ({ item: kb.byId.get(oid)!, rel }));
}

export const REL_LABEL: Record<string, string> = {
  associated_genre: '関連ジャンル',
  mentions: '本文で言及',
  compatible_with: '相性',
  realized_by_or_uses: '実現手段・使用',
  used_for: '用途',
  has_role: '役割',
  uses_technique: '使う技法',
  evokes: '連想',
  possible_duplicate_or_same_concept: '同名・同概念の候補',
};

export function refFromItem(it: KBItem) {
  return { id: it.id, text: jaName(it), en: enName(it) };
}

export function itemsOfIds(kb: KB, ids: string[]) {
  return ids.map((i) => kb.byId.get(i)).filter(Boolean) as KBItem[];
}

/** 統合DBの世界観・情景（WLD）を UI 上で「情景」と「世界観」に分けて提示する（表示上の分類。データは変更しない） */
export const SCENE_WLD = ['WLD-001', 'WLD-002', 'WLD-003', 'WLD-004', 'WLD-005', 'WLD-006', 'WLD-007', 'WLD-008', 'WLD-009', 'WLD-010', 'WLD-011', 'WLD-012', 'WLD-013'];
