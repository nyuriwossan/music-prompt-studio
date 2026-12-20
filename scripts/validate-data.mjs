// 統合データの再検証（Schema・ID重複・参照整合性・品質警告）。
// 実装側で独立に再実行する。エラーがあれば終了コード1。
import fs from 'node:fs';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const S = (f) => JSON.parse(fs.readFileSync(path.join(root, 'data/source', f), 'utf8'));
const P = (f) => JSON.parse(fs.readFileSync(path.join(root, 'public/data', f), 'utf8'));

const kb = S('integrated_knowledge_database.json');
const schema = S('knowledge_schema.json');
const tax = S('taxonomy_and_relations.json');
const rules = S('beginner_design_rules.json');
const presets = S('music_design_presets.json');
const svc = S('service_specs_and_conversion.json');
const sources = P('sources.json');
const audio = P('audio_manifest.json');

const errors = [];
const warnings = [];
const infos = [];
const stats = {};
const err = (code, msg, detail) => errors.push({ code, msg, detail });
const warn = (code, msg, detail) => warnings.push({ code, msg, detail });
const info = (code, msg, detail) => infos.push({ code, msg, detail });

// ---- 1. Schema ----
const ajv = new Ajv2020({ allErrors: true, strict: false });
const validate = ajv.compile(schema);
const ok = validate(kb);
stats.schema_valid = ok;
if (!ok) err('SCHEMA', `JSON Schema 検証エラー ${validate.errors.length} 件`, validate.errors.slice(0, 50));

// ---- 2. 件数 ----
const items = kb.items;
const byId = new Map();
const counts = {};
for (const it of items) counts[it.item_type] = (counts[it.item_type] || 0) + 1;
stats.item_count = items.length;
stats.counts_by_type = counts;
if (kb.metadata.item_count !== items.length) err('COUNT', `metadata.item_count(${kb.metadata.item_count}) と実件数(${items.length})が不一致`);
for (const [t, n] of Object.entries(kb.metadata.counts_by_type || {})) {
  if (counts[t] !== n) err('COUNT', `種別 ${t} の件数不一致 metadata=${n} 実数=${counts[t]}`);
}

// ---- 3. ID重複 ----
function dupCheck(label, ids) {
  const seen = new Set();
  const dups = new Set();
  for (const id of ids) {
    if (seen.has(id)) dups.add(id);
    seen.add(id);
  }
  stats[`dup_${label}`] = dups.size;
  if (dups.size) err('DUP_ID', `${label} にID重複 ${dups.size} 件`, [...dups]);
}
dupCheck('knowledge', items.map((x) => x.id));
dupCheck('rules', rules.rules.map((x) => x.id));
dupCheck('presets', presets.presets.map((x) => x.id));
dupCheck('sources', sources.sources.map((x) => x.id));
dupCheck('suno_knowledge', svc.suno_prompt_knowledge.knowledge.map((x) => x.id));
dupCheck('templates', svc.prompt_output_templates.templates.map((x) => x.id));
dupCheck('conflict_rules', svc.prompt_conflict_rules.rules.map((x) => x.id));
dupCheck('test_cases', svc.prompt_test_cases.test_cases.map((x) => x.id));
for (const it of items) byId.set(it.id, it);

// ---- 4. 参照整合性 ----
let broken = 0;
const brokenList = [];
function ref(from, to, where) {
  if (!byId.has(to)) {
    broken++;
    brokenList.push({ from, to, where });
  }
}
for (const it of items) for (const r of it.related_ids || []) ref(it.id, r, 'related_ids');
for (const r of tax.relations) {
  ref('relations', r.from_id, 'relations.from_id');
  ref('relations', r.to_id, 'relations.to_id');
}
const inTax = new Set();
for (const [type, cats] of Object.entries(tax.taxonomy)) {
  for (const [cat, ids] of Object.entries(cats)) {
    for (const id of ids) {
      ref(`taxonomy.${type}.${cat}`, id, 'taxonomy');
      inTax.add(id);
      const it = byId.get(id);
      if (it && it.item_type !== type) err('TAXONOMY_TYPE', `${id} は taxonomy.${type} に分類されているが item_type=${it.item_type}`);
    }
  }
}
const notInTax = items.filter((x) => !inTax.has(x.id)).map((x) => x.id);
stats.not_in_taxonomy = notInTax.length;
if (notInTax.length) warn('TAXONOMY_MISSING', `taxonomy に未掲載の項目 ${notInTax.length} 件`, notInTax);
for (const d of tax.possible_duplicates) for (const id of d.ids) ref('possible_duplicates', id, 'possible_duplicates');
for (const r of rules.rules) {
  for (const id of r.related_item_ids || []) ref(r.id, id, 'rules.related_item_ids');
  for (const m of r.methods || []) if (typeof m === 'object') for (const id of m.related_item_ids || []) ref(r.id, id, 'rules.methods.related_item_ids');
  // 記述中の [C-03/C-05] 形式の参照
  for (const m of r.methods || []) {
    const desc = typeof m === 'string' ? m : m.description;
    for (const mm of (desc || '').matchAll(/\[([A-Z]-\d{2}(?:\/[A-Z]-\d{2})*)\]/g)) for (const id of mm[1].split('/')) ref(r.id, id, 'rules.methods.description(テキスト内参照)');
  }
}
for (const p of presets.presets) {
  if (!byId.has(p.id)) err('PRESET_MISSING', `プリセット ${p.id} が統合DBに無い`);
  else {
    const k = byId.get(p.id);
    if (JSON.stringify(k) !== JSON.stringify(p)) warn('PRESET_DIFF', `プリセット ${p.id} の内容が統合DBと異なる`);
  }
  for (const id of p.related_ids || []) ref(p.id, id, 'presets.related_ids');
}
stats.broken_references = broken;
if (broken) err('BROKEN_REF', `不正参照 ${broken} 件`, brokenList);

// ---- 5. 出典参照 ----
const srcIds = new Set(sources.sources.map((s) => s.id));
stats.sources = sources.sources.length;
const methodCount = {};
for (const s of sources.sources) methodCount[s.method] = (methodCount[s.method] || 0) + 1;
stats.source_methods = methodCount;
let badSrc = [];
let missingSrcItems = 0;
for (const it of items) {
  if (!it.source_ids || it.source_ids.length === 0) missingSrcItems++;
  for (const s of it.source_ids || []) if (!srcIds.has(s)) badSrc.push({ item: it.id, source: s });
}
stats.items_without_source = missingSrcItems;
if (badSrc.length) err('BROKEN_SOURCE', `統合DBの出典ID不正 ${badSrc.length} 件`, badSrc);
// 接頭辞なしIDは文脈（DR）で解決
const unprefixed = [];
const unresolved = [];
for (const r of rules.rules) {
  for (const s of r.source_ids || []) {
    const full = s.startsWith('DR-') ? s : `${r.source_dr}-${s}`;
    if (!s.startsWith('DR-')) unprefixed.push(`${r.id}:${s}→${full}`);
    if (!srcIds.has(full)) unresolved.push(`${r.id}:${s}`);
  }
}
const svcIds = [];
for (const sv of svc.service_specifications.services) {
  for (const s of sv.source_ids || []) svcIds.push([sv.service, s]);
  for (const si of sv.spec_items || []) for (const s of si.source_ids || []) svcIds.push([sv.service, s]);
}
for (const k of svc.suno_prompt_knowledge.knowledge) for (const s of k.source_ids || []) svcIds.push([k.id, s]);
for (const r of svc.prompt_conflict_rules.rules) for (const s of r.source_ids || []) svcIds.push([r.id, s]);
for (const [where, s] of svcIds) {
  const full = s.startsWith('DR-') ? s : `DR-04-${s}`;
  if (!s.startsWith('DR-')) unprefixed.push(`${where}:${s}→${full}`);
  if (!srcIds.has(full)) unresolved.push(`${where}:${s}`);
}
stats.unprefixed_source_refs = unprefixed.length;
if (unprefixed.length) info('SOURCE_PREFIX', `接頭辞なし出典ID ${unprefixed.length} 件（初心者ルールはDR-03、サービス仕様はDR-04として解決）`, unprefixed.slice(0, 20));
if (unresolved.length) err('BROKEN_SOURCE', `文脈解決後も見つからない出典ID ${unresolved.length} 件`, unresolved);

// ---- 6. 試聴マニフェスト ----
for (const [id, a] of Object.entries(audio.instruments)) {
  const it = byId.get(id);
  if (!it || it.item_type !== 'instrument') err('AUDIO_REF', `試聴カタログの ${id} が楽器として存在しない`);
  if (a.status === 'real') {
    const s = audio.samples[a.sample];
    if (!s) err('AUDIO_SAMPLE', `${id} の音源 ${a.sample} がマニフェストに無い`);
    else for (const f of Object.values(s.notes || s.hits || {})) if (!fs.existsSync(path.join(root, 'public', f))) err('AUDIO_FILE', `音声ファイルが無い: ${f}`);
  }
}
const audioCount = { real: 0, approx: 0, synth: 0, none: 0 };
for (const it of items.filter((x) => x.item_type === 'instrument')) audioCount[audio.instruments[it.id]?.status || 'none']++;
stats.audio_status = audioCount;

// ---- 7. 品質警告（元データの不備。削除・改変はせず、表示側で扱う） ----
const stable = svc.service_specifications.services.find((s) => s.service === 'Stable Audio');
const udio = svc.service_specifications.services.find((s) => s.service === 'Udio');
if (stable && udio && JSON.stringify(stable.comparison) === JSON.stringify(udio.comparison)) {
  warn('SERVICE_COMPARISON_COPY', 'Stable Audio の comparison 欄が Udio と完全に同一（転記ミスの可能性）。アプリでは Stable Audio の比較表を表示せず spec_items のみ使用', { service: 'Stable Audio' });
}
for (const sv of svc.service_specifications.services) {
  for (const si of sv.spec_items || []) {
    if (si.evidence_type === '公式' && /第三者/.test(si.description) && !/公式\s*S\d/.test(si.description)) {
      warn('EVIDENCE_LABEL', `${sv.service}「${si.label || "見出しなし"}」は evidence_type=公式 だが本文に第三者情報を含む。アプリでは項目ラベルより本文中の【公式】【第三者】区分を優先して表示`, si.description.slice(0, 80));
    }
  }
}
const doujou = items.filter((x) => (x.techniques || []).includes('同上')).map((x) => x.id);
if (doujou.length) warn('TECHNIQUE_DOUJOU', `techniques に「同上」表記 ${doujou.length} 件（原文のまま保持し、表示時に注記）`, doujou);
const promptTypes = {};
for (const it of items) promptTypes[`${it.item_type}:${Array.isArray(it.prompt_en) ? 'array' : typeof it.prompt_en}`] = 1;
info('PROMPT_EN_TYPE', 'prompt_en の型が種別により文字列/配列で混在。アプリは prompt_en_list を正とする', Object.keys(promptTypes));
const miss = (f) => items.filter((x) => x[f] == null || (Array.isArray(x[f]) && x[f].length === 0)).length;
stats.missing = { definition: miss('definition'), uses: miss('uses'), source_ids: miss('source_ids'), plain: miss('plain') };
const plainSrc = {};
for (const it of items) plainSrc[it.plain_source] = (plainSrc[it.plain_source] || 0) + 1;
stats.plain_source = plainSrc;
if (items.some((x) => x.ai_verified !== false)) err('AI_VERIFIED', 'ai_verified が false でない項目がある');
stats.ai_verified_false = items.filter((x) => x.ai_verified === false).length;
const relDup = new Map();
for (const r of tax.relations) {
  const k = `${r.from_id}|${r.to_id}|${r.relation_type}`;
  relDup.set(k, (relDup.get(k) || 0) + 1);
}
const exactDup = [...relDup.values()].filter((v) => v > 1).length;
stats.relations = tax.relations.length;
if (exactDup) info('RELATION_DUP', `from/to/type が同一の関係 ${exactDup} 組（basis違いを含む。削除せず保持）`);
warn('AUDITION_TABLE', 'audition_data.md の楽器別表は全96楽器の試聴方法を「VSCO2 CE切り出し」としているが、VSCO 2 CE に収録のない楽器（箏・尺八など）が多い。実装ではリポジトリ実在ファイルで確認した楽器のみ実音源とし、他は近似・合成・未対応と区別');

const report = {
  checked_at: new Date().toISOString(),
  result: errors.length ? 'FAIL' : 'PASS',
  stats,
  errors,
  warnings,
  infos,
};
fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
fs.writeFileSync(path.join(root, 'reports/data-validation.json'), JSON.stringify(report, null, 1));
fs.writeFileSync(path.join(root, 'public/data/validation_summary.json'), JSON.stringify({ result: report.result, checked_at: report.checked_at, stats, warnings: warnings.map((w) => ({ code: w.code, msg: w.msg })) }, null, 1));

const lines = [
  '# データ検証レポート（実装側で再実行）',
  '',
  `- 実行日時: ${report.checked_at}`,
  `- 結果: **${report.result}**（エラー ${errors.length} / 警告 ${warnings.length} / 参考 ${infos.length}）`,
  `- JSON Schema 検証: ${stats.schema_valid ? '合格' : '不合格'}`,
  `- 項目数: ${stats.item_count} ${JSON.stringify(stats.counts_by_type)}`,
  `- ID重複: 知識 ${stats.dup_knowledge} / ルール ${stats.dup_rules} / プリセット ${stats.dup_presets} / 出典 ${stats.dup_sources}`,
  `- 参照整合性: 関係 ${stats.relations} 件、不正参照 ${stats.broken_references} 件、taxonomy未掲載 ${stats.not_in_taxonomy} 件`,
  `- 出典: ${stats.sources} 件 ${JSON.stringify(stats.source_methods)}、出典なし項目 ${stats.items_without_source} 件`,
  `- 欠損: ${JSON.stringify(stats.missing)}`,
  `- plain_source: ${JSON.stringify(stats.plain_source)}`,
  `- ai_verified:false 項目: ${stats.ai_verified_false}`,
  `- 試聴区分（96楽器）: ${JSON.stringify(stats.audio_status)}`,
  '',
  '## エラー',
  ...(errors.length ? errors.map((e) => `- [${e.code}] ${e.msg}`) : ['- なし']),
  '',
  '## 警告（元データの不備。削除・改変せず表示側で扱う）',
  ...(warnings.length ? warnings.map((e) => `- [${e.code}] ${e.msg}`) : ['- なし']),
  '',
  '## 参考情報',
  ...(infos.length ? infos.map((e) => `- [${e.code}] ${e.msg}`) : ['- なし']),
  '',
];
fs.writeFileSync(path.join(root, 'reports/data-validation.md'), lines.join('\n'));
console.log(lines.slice(0, 14).join('\n'));
if (errors.length) {
  console.error(JSON.stringify(errors, null, 1).slice(0, 3000));
  process.exit(1);
}
