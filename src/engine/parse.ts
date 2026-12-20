// プリセット記述・感情の実現方法（統合DBのテキスト）から設計要素を抽出する。
// 抽出はルールベースの読み取りであり、原文の意味を超える推測はしない。
import type { KB, KBItem } from '../data/kb';
import { jaName, enName } from '../data/kb';
import type { Ref, Role, KeySpec } from '../model/types';

export interface ParsedDesign {
  bpm?: number;
  bpmRange?: [number, number];
  meter?: string;
  key?: KeySpec;
  modeWords: string[];
  instruments: { ref: Ref; role: Role }[];
  genres: Ref[];
  techniques: Ref[];
  theory: Ref[];
  structure?: string;
  vocal?: 'instrumental' | 'choir' | 'voice' | 'whisper';
  notes: string[];
}

/** プリセット記述に出てくる総称語 → 統合DBの楽器ID（総称は代表楽器へ。対応できない語は自由入力として保持） */
const GENERIC: [RegExp, string | null, string, string][] = [
  // [語, 楽器ID or null, 表示名, 英語]
  [/低弦/, 'INS-004', 'コントラバス', 'double bass'],
  [/弦パッド/, null, '弦楽パッド', 'string pad'],
  [/弦楽?/, null, '弦楽合奏', 'strings'],
  [/合唱|クワイア/, 'INS-096', '人の声・合唱', 'choir'],
  [/太鼓/, 'INS-072', '太鼓', 'taiko'],
  [/ドラム/, 'INS-067', 'ドラムセット', 'drum kit'],
  [/歪みギター/, 'INS-009', 'エレキギター', 'distorted electric guitar'],
  [/アコギ/, 'INS-008', 'アコースティックギター', 'acoustic guitar'],
  [/ギター/, 'INS-009', 'エレキギター', 'electric guitar'],
  [/シンセ・パッド|パッド/, 'INS-093', 'シンセパッド', 'synth pad'],
  [/シンセ/, 'INS-091', 'アナログシンセサイザー', 'synthesizer'],
  [/Rhodes風ピアノ/, 'INS-089', 'エレクトリックピアノ', 'Rhodes-style electric piano'],
  [/オルガン/, 'INS-085', 'パイプオルガン', 'organ'],
  [/鐘/, 'INS-071', 'チューブラーベル', 'bells'],
  [/サックス/, 'INS-043', 'サクソフォン', 'saxophone'],
  [/オルゴール/, null, 'オルゴール', 'music box'],
  [/金属打楽器/, null, '金属打楽器', 'metallic percussion'],
  [/反復低音|低音/, null, '低音', 'bass'],
  [/管弦楽/, null, '管弦楽', 'orchestra'],
  [/木管/, null, '木管楽器', 'woodwinds'],
  [/手拍子/, null, '手拍子', 'handclaps'],
  [/ボーカル/, null, 'ボーカル', 'vocal'],
];

const ROLE_WORDS: [RegExp, Role][] = [
  [/主旋律|主題|主役/, 'lead'],
  [/対旋律/, 'counter'],
  [/伴奏|パッド|オスティナート|推進|シーケンス/, 'harmony'],
  [/低音|低弦/, 'bass'],
  [/打|太鼓|ドラム|パルス/, 'rhythm'],
];

const MODE_WORDS: [RegExp, string][] = [
  [/Dorian/i, 'dorian'],
  [/Lydian/i, 'lydian'],
  [/Phrygian/i, 'phrygian'],
  [/Mixolydian/i, 'mixolydian'],
  [/陰旋法|都節/, 'miyakobushi'],
  [/ヨナ抜き/, 'yonanuki'],
  [/短調/, 'minor'],
  [/長調/, 'major'],
];

function instrumentIndex(kb: KB) {
  const list: [string, KBItem][] = [];
  for (const it of kb.byType.instrument) {
    list.push([it.name_ja, it]);
    for (const a of it.aliases || []) if (a.length >= 2 && /[^\x00-\x7f]/.test(a)) list.push([a, it]);
  }
  return list.sort((a, b) => b[0].length - a[0].length);
}

export function parseDesignText(kb: KB, text: string): ParsedDesign {
  const out: ParsedDesign = { modeWords: [], instruments: [], genres: [], techniques: [], theory: [], notes: [] };
  const bpm = text.match(/(\d{2,3})\s*(?:-|〜|~|–)\s*(\d{2,3})\s*BPM|(\d{2,3})\s*BPM/i);
  if (bpm) {
    if (bpm[1]) {
      out.bpmRange = [+bpm[1], +bpm[2]];
      out.bpm = Math.round((+bpm[1] + +bpm[2]) / 2);
    } else out.bpm = +bpm[3];
  }
  const meter = text.match(/\b(\d{1,2}\/\d{1,2})\b/);
  if (meter) out.meter = meter[1];
  for (const [re, m] of MODE_WORDS)
    if (re.test(text)) {
      out.modeWords.push(m);
      if (!out.key) out.key = { mode: m };
    }
  if (/無拍|拍感弱/.test(text)) out.notes.push('拍感を弱める');
  if (/声なし|インスト/.test(text)) out.vocal = 'instrumental';
  else if (/合唱/.test(text)) out.vocal = 'choir';
  else if (/囁き|ボーカル/.test(text)) out.vocal = 'voice';
  const struct = text.match(/A-B-A|ABA|序破急|主題提示→展開|静→拡大|静→強|ビルド→解放|段階激化|短ループ\+展開|ループ/);
  if (struct) out.structure = struct[0];

  // 楽器: 「、」「+」「/」で区切った各片から楽器名と役割を読む
  const idx = instrumentIndex(kb);
  const seen = new Set<string>();
  const parts = text.split(/[、,，+＋\/／]/);
  for (const part of parts) {
    let role: Role | null = null;
    for (const [re, r] of ROLE_WORDS) if (re.test(part)) {
      role = r;
      break;
    }
    let found = false;
    for (const [name, it] of idx) {
      if (part.includes(name)) {
        if (!seen.has(it.id)) {
          seen.add(it.id);
          out.instruments.push({ ref: { id: it.id, text: jaName(it), en: enName(it) }, role: role || 'harmony' });
        }
        found = true;
        break;
      }
    }
    if (found) continue;
    for (const [re, id, ja, en] of GENERIC) {
      if (re.test(part)) {
        const key = id || ja;
        if (!seen.has(key)) {
          seen.add(key);
          const it = id ? kb.byId.get(id) : undefined;
          let r: Role = role || 'harmony';
          if (!role && /低/.test(ja)) r = 'bass';
          if (!role && /太鼓|ドラム|打楽器|手拍子/.test(ja)) r = 'rhythm';
          if (!role && /パッド/.test(ja)) r = 'pad';
          out.instruments.push({ ref: it ? { id: it.id, text: jaName(it), en } : { text: ja, en }, role: r });
        }
        break;
      }
    }
  }
  // ジャンル・技法・理論は統合DBの名称が本文に現れる場合のみ
  for (const it of kb.byType.genre) if (it.name_ja.length >= 2 && text.includes(it.name_ja)) out.genres.push({ id: it.id, text: jaName(it), en: enName(it) });
  for (const w of ['バラード', 'フォーク', 'ロック', 'EDM', 'R&B', 'ジャズ', 'アンビエント', '行進', 'ワルツ']) {
    if (text.includes(w) && !out.genres.some((g) => g.text.includes(w))) {
      const g = kb.byType.genre.find((x) => x.name_ja.includes(w) || (x.aliases || []).some((a) => a.includes(w)));
      if (g) out.genres.push({ id: g.id, text: jaName(g), en: enName(g) });
    }
  }
  for (const it of kb.byType.technique) if (it.name_ja.length >= 3 && text.includes(it.name_ja)) out.techniques.push({ id: it.id, text: jaName(it), en: enName(it) });
  if (/ピチカート/.test(text) && !out.techniques.some((t) => t.id === 'TEC-006')) {
    const t = kb.byId.get('TEC-006');
    if (t) out.techniques.push({ id: t.id, text: jaName(t), en: enName(t) });
  }
  return out;
}
