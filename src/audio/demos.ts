// 試聴フレーズ（すべてこのアプリのためのオリジナルの短い音型。既存楽曲は使わない）。
import { instrumentAudio, type Variant, type Voice, type NoteEv } from './engine';

const PIANO: Voice = { kind: 'sampler', key: 'INS-083' };
const PERC: Voice = { kind: 'perc', key: 'perc' };

/** 基本の試聴フレーズ（音度：半音数、拍） */
const PHRASE: [number, number][] = [
  [0, 0.5], [4, 0.5], [7, 0.5], [9, 0.5], [7, 1], [4, 0.5], [2, 0.5], [0, 1.5],
];
const PHRASE_MINOR: [number, number][] = [
  [0, 0.5], [3, 0.5], [7, 0.5], [8, 0.5], [7, 1], [3, 0.5], [2, 0.5], [0, 1.5],
];

export function phraseEvents(base: number, bpm = 96, shape = PHRASE, opts: { legato?: number; vel?: number; velRamp?: [number, number] } = {}): { events: NoteEv[]; length: number } {
  const beat = 60 / bpm;
  let t = 0;
  const events: NoteEv[] = [];
  shape.forEach(([deg, b], i) => {
    const vel = opts.velRamp ? opts.velRamp[0] + ((opts.velRamp[1] - opts.velRamp[0]) * i) / (shape.length - 1) : opts.vel ?? 0.75;
    events.push({ t, midi: [base + deg], dur: Math.max(0.08, b * beat * (opts.legato ?? 0.95)), vel });
    t += b * beat;
  });
  return { events, length: t + 0.8 };
}

export function voiceFor(insId: string): Voice | null {
  const a = instrumentAudio(insId);
  if (a.status === 'none') return null;
  if (a.status === 'real' && a.sample === 'perc') return PERC;
  if (a.status === 'real') return { kind: 'sampler', key: a.sample! };
  if (a.synth === 'drumkit' || a.synth === 'drummachine') return { kind: 'kit', key: 'kit' };
  return { kind: 'synth', key: a.synth! };
}

function kitPattern(bpm = 100, bars = 2, swing = false): NoteEv[] {
  const beat = 60 / bpm;
  const ev: NoteEv[] = [];
  for (let b = 0; b < bars * 4; b++) {
    const t = b * beat;
    if (b % 2 === 0) ev.push({ t, dur: 0.3, hit: 'kick' });
    else ev.push({ t, dur: 0.15, hit: 'snare' });
    ev.push({ t, dur: 0.05, hit: 'hat', vel: 0.5 });
    ev.push({ t: t + beat * (swing ? 0.66 : 0.5), dur: 0.05, hit: 'hat', vel: 0.35 });
  }
  return ev;
}
function congaPattern(bpm = 100, bars = 2): NoteEv[] {
  const beat = 60 / bpm;
  const ev: NoteEv[] = [];
  const pat: [number, string][] = [[0, 'tumba'], [1, 'conga_tap'], [1.5, 'conga_open'], [2.5, 'conga_tap'], [3, 'conga_open'], [3.5, 'quinto']];
  for (let b = 0; b < bars; b++) for (const [x, h] of pat) ev.push({ t: (b * 4 + x) * beat, dur: 0.3, hit: h, vel: 0.8 });
  return ev;
}

/** 楽器の試聴（同じフレーズ） */
export function instrumentVariant(insId: string, name: string, bpm = 96): Variant | null {
  const a = instrumentAudio(insId);
  const v = voiceFor(insId);
  if (!v) return null;
  if (a.percussive) {
    if (v.kind === 'perc') return { label: name, voice: v, events: congaPattern(bpm), length: (8 * 60) / bpm };
    if (v.kind === 'kit') return { label: name, voice: v, events: kitPattern(bpm), length: (8 * 60) / bpm };
    if (v.kind === 'sampler') {
      // ティンパニ：音程のある打楽器として短いリズム
      const beat = 60 / bpm;
      const base = a.baseMidi || 46;
      const ev: NoteEv[] = [[0, 0], [1, 0], [2, 5], [3, 0], [4, 7], [6, 0]].map(([t, d]) => ({ t: t * beat, midi: [base + d], dur: beat * 0.9, vel: t === 0 ? 0.9 : 0.7 }));
      return { label: name, voice: v, events: ev, length: 8 * beat };
    }
  }
  const { events, length } = phraseEvents(a.baseMidi || 60, bpm);
  return { label: name, voice: v, events, length };
}

export interface Demo {
  id: string;
  group: string;
  label: string;
  plain: string;
  kb: string[];
  variants: () => Variant[];
  sourceNote: string;
}

const pianoPhrase = (label: string, bpm: number, shape = PHRASE, opts = {}): Variant => {
  const { events, length } = phraseEvents(60, bpm, shape, opts);
  return { label, voice: PIANO, events, length };
};
const scale = (label: string, steps: number[], base = 60): Variant => {
  const up = [0, ...steps];
  const seq = [...up, ...up.slice(0, -1).reverse()];
  const beat = 0.28;
  return { label, voice: PIANO, events: seq.map((s, i) => ({ t: i * beat, midi: [base + s], dur: beat * 0.95, vel: 0.7 })), length: seq.length * beat + 0.6 };
};
const chords = (label: string, list: number[][], beat = 1.1): Variant => ({
  label,
  voice: PIANO,
  events: list.map((c, i) => ({ t: i * beat, midi: c, dur: beat * 0.95, vel: 0.62 })),
  length: list.length * beat + 0.8,
});
const meter = (label: string, beats: number, sub: number, accents: number[], bpm: number, bars = 2): Variant => {
  const step = 60 / bpm / sub;
  const ev: NoteEv[] = [];
  const n = beats * bars;
  for (let i = 0; i < n; i++) {
    const pos = i % beats;
    const strong = pos === 0;
    const acc = accents.includes(pos);
    ev.push({ t: i * step, dur: 0.2, hit: strong ? 'bd' : 'claves', vel: strong ? 0.95 : acc ? 0.75 : 0.4 });
  }
  return { label, voice: PERC, events: ev, length: n * step + 0.4 };
};
const rhythm = (label: string, bpm: number, hits: [number, string, number?][], bars = 2): Variant => {
  const beat = 60 / bpm;
  const ev: NoteEv[] = [];
  for (let b = 0; b < bars; b++) for (const [x, h, v] of hits) ev.push({ t: (b * 4 + x) * beat, dur: 0.2, hit: h, vel: v ?? 0.8 });
  return { label, voice: PERC, events: ev, length: bars * 4 * beat + 0.3 };
};
const tech = (label: string, key: string, base: number, legato: number, bpm = 100): Variant => {
  const { events, length } = phraseEvents(base, bpm, PHRASE, { legato });
  return { label, voice: { kind: 'sampler', key }, events, length };
};

const C = 60;
export const DEMOS: Demo[] = [
  { id: 'tempo', group: 'テンポ', label: '同じ旋律を3つのテンポで', plain: '遅い（60）→ ふつう（100）→ 速い（140）BPM', kb: ['B-01', 'B-11'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [pianoPhrase('60 BPM', 60), pianoPhrase('100 BPM', 100), pianoPhrase('140 BPM', 140)] },
  { id: 'meter', group: '拍子', label: '4/4・3/4・6/8 の比較', plain: '低い太鼓の音が小節の頭。6/8は大きく2つに揺れる', kb: ['B-02', 'B-03'], sourceNote: '大太鼓・クラベス録音（VSCO 2 CE）', variants: () => [meter('4/4', 4, 1, [2], 110), meter('3/4', 3, 1, [], 120), meter('6/8', 6, 3, [3], 70)] },
  { id: 'meter_odd', group: '拍子', label: '3/4 と 6/8 の違い', plain: 'どちらも6つの細かい音だが、まとまり方（3×2 か 2×3）が違う', kb: ['B-02', 'B-03', 'B-09'], sourceNote: '大太鼓・クラベス録音（VSCO 2 CE）', variants: () => [meter('3/4（2つずつ×3）', 6, 2, [2, 4], 70), meter('6/8（3つずつ×2）', 6, 3, [3], 70)] },
  { id: 'meter_5', group: '拍子', label: '変拍子 5/4・7/8', plain: '拍のまとまりが不揃いな拍子', kb: ['B-04', 'NWT-025'], sourceNote: '大太鼓・クラベス録音（VSCO 2 CE）', variants: () => [meter('5/4（3+2）', 5, 1, [3], 120), meter('7/8（2+2+3）', 7, 2, [2, 4], 90)] },
  { id: 'rhythm', group: 'リズムパターン', label: 'ストレート・スウィング・シャッフル', plain: '8分音符を均等に刻むか、跳ねるか', kb: ['B-07'], sourceNote: 'クラベス・大太鼓録音（VSCO 2 CE）', variants: () => [rhythm('ストレート', 100, [[0, 'bd', 0.9], [0.5, 'claves', 0.5], [1, 'claves', 0.7], [1.5, 'claves', 0.5], [2, 'bd', 0.9], [2.5, 'claves', 0.5], [3, 'claves', 0.7], [3.5, 'claves', 0.5]]), rhythm('スウィング（跳ねる）', 100, [[0, 'bd', 0.9], [0.66, 'claves', 0.5], [1, 'claves', 0.7], [1.66, 'claves', 0.5], [2, 'bd', 0.9], [2.66, 'claves', 0.5], [3, 'claves', 0.7], [3.66, 'claves', 0.5]])] },
  { id: 'backbeat', group: 'リズムパターン', label: 'バックビート・4つ打ち・シンコペーション', plain: '2・4拍目の強調／毎拍の低音／拍の裏の強調', kb: ['B-06', 'B-05', 'B-10'], sourceNote: '大太鼓・小太鼓・タンバリン録音（VSCO 2 CE）', variants: () => [rhythm('バックビート', 100, [[0, 'bd'], [1, 'snare'], [2, 'bd'], [3, 'snare']]), rhythm('4つ打ち', 120, [[0, 'bd'], [0.5, 'tamb', 0.5], [1, 'bd'], [1.5, 'tamb', 0.5], [2, 'bd'], [2.5, 'tamb', 0.5], [3, 'bd'], [3.5, 'tamb', 0.5]]), rhythm('シンコペーション', 100, [[0, 'bd'], [0.75, 'snare'], [1.5, 'bd'], [2.5, 'snare'], [3, 'bd', 0.6]])] },
  { id: 'tresillo', group: 'リズムパターン', label: '3+3+2（トレシーロ）', plain: '8つの細かい音を 3・3・2 でまとめる型', kb: ['B-10'], sourceNote: 'コンガ・クラベス録音（VSCO 2 CE）', variants: () => [rhythm('3+3+2', 100, [[0, 'conga_open'], [1.5, 'conga_open'], [3, 'conga_open'], [0, 'claves', 0.4], [1, 'claves', 0.4], [2, 'claves', 0.4], [3, 'claves', 0.4]])] },
  { id: 'majmin', group: '音階・旋法', label: '同じ旋律の長調と短調', plain: '第3音などを半音下げるだけで印象が変わる（印象は文脈次第）', kb: ['A-01', 'A-02'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [pianoPhrase('長調', 92), pianoPhrase('短調', 92, PHRASE_MINOR)] },
  { id: 'scales', group: '音階・旋法', label: '長音階・自然短音階・和声的短音階', plain: 'ドから上がって下りる', kb: ['A-01', 'A-02', 'A-03', 'A-04'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [scale('長音階', [2, 4, 5, 7, 9, 11, 12]), scale('自然短音階', [2, 3, 5, 7, 8, 10, 12]), scale('和声的短音階', [2, 3, 5, 7, 8, 11, 12])] },
  { id: 'modes', group: '音階・旋法', label: '教会旋法（ドリア・フリギア・リディア・ミクソリディア）', plain: '同じ主音で旋法を比べる（印象は慣習的連想）', kb: ['A-05'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [scale('ドリア', [2, 3, 5, 7, 9, 10, 12]), scale('フリギア', [1, 3, 5, 7, 8, 10, 12]), scale('リディア', [2, 4, 6, 7, 9, 11, 12]), scale('ミクソリディア', [2, 4, 5, 7, 9, 10, 12])] },
  { id: 'penta', group: '音階・旋法', label: '五音音階・日本の音階', plain: 'ペンタトニック／ヨナ抜き／都節／琉球（平均律ピアノでの近似）', kb: ['A-06', 'A-07', 'NWT-003', 'NWT-005', 'NWT-002'], sourceNote: 'ピアノ録音（VSCO 2 CE）。日本の音階の音程は平均律での近似', variants: () => [scale('長調の五音（ヨナ抜き）', [2, 4, 7, 9, 12]), scale('都節（陰旋法・近似）', [1, 5, 7, 8, 12]), scale('琉球音階（近似）', [4, 5, 7, 11, 12])] },
  { id: 'other_scales', group: '音階・旋法', label: '全音音階・ブルース音階', plain: '浮遊する全音音階、ブルースの音', kb: ['A-06'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [scale('全音音階', [2, 4, 6, 8, 10, 12]), scale('ブルース音階', [3, 5, 6, 7, 10, 12])] },
  { id: 'chords', group: 'コード', label: '和音の響き（長・短・maj7・sus4・減）', plain: 'ドを根音にした和音を比べる', kb: ['A-09', 'A-15'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [chords('長三和音', [[C, C + 4, C + 7]]), chords('短三和音', [[C, C + 3, C + 7]]), chords('メジャーセブンス', [[C, C + 4, C + 7, C + 11]]), chords('サスフォー', [[C, C + 5, C + 7]]), chords('減三和音', [[C, C + 3, C + 6]])] },
  { id: 'prog', group: 'コード進行', label: '定番のコード進行', plain: 'I–V–vi–IV／vi–IV–I–V／ii–V–I（ハ長調）', kb: ['A-10', 'A-09', 'A-11'], sourceNote: 'ピアノ録音（VSCO 2 CE）。進行の型そのものは一般的な和声の型', variants: () => [chords('I–V–vi–IV', [[48, 64, 67, 72], [43, 62, 67, 71], [45, 64, 69, 72], [41, 65, 69, 72]]), chords('vi–IV–I–V', [[45, 64, 69, 72], [41, 65, 69, 72], [48, 64, 67, 72], [43, 62, 67, 71]]), chords('ii–V–I', [[50, 65, 69, 72], [43, 65, 71, 74], [48, 64, 67, 71]])] },
  { id: 'prog_minor', group: 'コード進行', label: '短調の進行と借用和音', plain: 'i–VII–VI–VII／i–VII–VI–V（イ短調）／IV と iv の違い', kb: ['A-10', 'A-13', 'A-05'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [chords('i–VII–VI–VII', [[45, 64, 69, 72], [43, 62, 67, 71], [41, 65, 69, 72], [43, 62, 67, 71]]), chords('i–VII–VI–V', [[45, 64, 69, 72], [43, 62, 67, 71], [41, 65, 69, 72], [40, 64, 68, 71]]), chords('I–IV–iv–I（借用）', [[48, 64, 67, 72], [41, 65, 69, 72], [41, 65, 68, 72], [48, 64, 67, 72]])] },
  { id: 'legato', group: '演奏技法', label: 'レガートとスタッカート（ピアノ）', plain: '音をつなげるか、短く切るか', kb: ['TEC-001', 'TEC-002', 'F-03'], sourceNote: 'ピアノ録音（VSCO 2 CE）', variants: () => [pianoPhrase('レガート', 96, PHRASE, { legato: 1.15 }), pianoPhrase('スタッカート', 96, PHRASE, { legato: 0.25 })] },
  { id: 'violin_tech', group: '演奏技法', label: 'ヴァイオリンの奏法（アルコ・スピッカート・ピチカート・トレモロ）', plain: '弓で弾く／弓を弾ませる／指ではじく／細かく震わせる', kb: ['TEC-007', 'TEC-009', 'TEC-006', 'TEC-008', 'F-07', 'TEC-003'], sourceNote: 'ソロ・ヴァイオリン録音（VSCO 2 CE）', variants: () => [tech('アルコ（ビブラート）', 'INS-001', 67, 0.98), tech('スピッカート', 'INS-001_spic', 67, 0.3), tech('ピチカート', 'INS-001_pizz', 67, 0.5), tech('トレモロ', 'INS-001_trem', 67, 0.98)] },
  { id: 'dynamics', group: '強弱', label: '弱く・強く／クレッシェンド・ディミヌエンド', plain: '音の大きさの違いと、だんだん大きく・小さく', kb: ['F-01', 'F-02'], sourceNote: 'ピアノ録音（VSCO 2 CE）。音量は打鍵の強さの近似', variants: () => [pianoPhrase('p（弱く）', 96, PHRASE, { vel: 0.25 }), pianoPhrase('f（強く）', 96, PHRASE, { vel: 0.95 }), pianoPhrase('クレッシェンド', 96, PHRASE, { velRamp: [0.15, 1] }), pianoPhrase('ディミヌエンド', 96, PHRASE, { velRamp: [1, 0.15] })] },
];
export const DEMO_GROUPS = [...new Set(DEMOS.map((d) => d.group))];
export function demosForItem(id: string) {
  return DEMOS.filter((d) => d.kb.includes(id));
}
