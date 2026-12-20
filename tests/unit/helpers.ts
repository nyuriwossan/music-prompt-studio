import fs from 'node:fs';
import path from 'node:path';
import { buildKB, setKB, type KB } from '../../src/data/kb';

const root = path.resolve(__dirname, '../..');
const J = (f: string) => JSON.parse(fs.readFileSync(path.join(root, 'public/data', f), 'utf8'));
let kb: KB | null = null;
export function loadTestKB(): KB {
  if (kb) return kb;
  kb = buildKB({
    kb: J('integrated_knowledge_database.json'),
    tax: J('taxonomy_and_relations.json'),
    rules: J('beginner_design_rules.json'),
    presets: J('music_design_presets.json'),
    sources: J('sources.json'),
    services: J('service_specs_and_conversion.json'),
    audio: J('audio_manifest.json'),
  });
  setKB(kb);
  return kb;
}
export const ROOT = root;
