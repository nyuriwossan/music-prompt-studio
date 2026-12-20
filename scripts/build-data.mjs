// 元データ（data/source）から実行時用の派生データを生成する。元データは変更しない。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = path.join(root, 'data/source');
const out = path.join(root, 'public/data');
fs.mkdirSync(out, { recursive: true });

// 1) 元JSONを公開ディレクトリへ（内容は無変更のコピー）
const copyFiles = [
  'integrated_knowledge_database.json',
  'taxonomy_and_relations.json',
  'beginner_design_rules.json',
  'music_design_presets.json',
  'service_specs_and_conversion.json',
];
for (const f of copyFiles) fs.copyFileSync(path.join(src, f), path.join(out, f));

// 2) sources.md → sources.json（ID・確認方法・本文・URL）
const md = fs.readFileSync(path.join(src, 'sources.md'), 'utf8');
const sources = [];
for (const line of md.split('\n')) {
  const m = line.match(/^- \*\*\[([^\]]+)\]\*\* \(([a-z_]+)\)\s*(.*)$/);
  if (!m) continue;
  const urls = [...m[3].matchAll(/https?:\/\/[^\s）)]+/g)].map((x) => x[0]);
  sources.push({ id: m[1], method: m[2], text: m[3].trim(), urls });
}
fs.writeFileSync(path.join(out, 'sources.json'), JSON.stringify({ generated_from: 'sources.md', count: sources.length, sources }, null, 1));

// 3) 試聴マニフェスト
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'data/audio_catalog.json'), 'utf8'));
const vsco = JSON.parse(fs.readFileSync(path.join(root, 'data/vsco_manifest.json'), 'utf8'));
const samples = {};
for (const [key, v] of Object.entries(vsco)) {
  if (v.notes) samples[key] = { notes: Object.fromEntries(Object.entries(v.notes).map(([k, n]) => [k, n.file])), sfz: v.sfz };
  if (v.hits) samples[key] = { hits: Object.fromEntries(Object.entries(v.hits).map(([k, n]) => [k, n.file])), sfz: v.sfz };
}
const audio = {
  note: catalog.note,
  source: {
    name: 'VS Chamber Orchestra: Community Edition (VSCO 2 CE)',
    license: 'CC0 1.0 Universal',
    repository: 'https://github.com/sgossner/VSCO-2-CE',
    commit: '440300901dfe9275fd84e0b7763af1f8443ae62e',
    officialPage: 'https://versilian-studios.com/vsco-community/',
    credit: 'Recorded by Sam Gossner & Simon Dalzell (Organ / Upright Piano: Simon Dalzell of Ivy Audio). Versilian Studios.',
  },
  instruments: catalog.instruments,
  samples,
};
fs.writeFileSync(path.join(out, 'audio_manifest.json'), JSON.stringify(audio, null, 1));

// 4) メタ情報（ハッシュ）
const meta = { built_at: new Date().toISOString(), files: {} };
for (const f of fs.readdirSync(src)) {
  const buf = fs.readFileSync(path.join(src, f));
  meta.files[f] = { bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
}
fs.writeFileSync(path.join(out, 'data_meta.json'), JSON.stringify(meta, null, 1));
console.log(`build-data: sources=${sources.length}, audio instruments=${Object.keys(catalog.instruments).length}`);
