// アプリ側の選択肢語彙（UI用）。音楽知識は統合DBを正とし、ここは操作用の定型語彙と日英表記のみ。
// en はプロンプト出力に使う英語表現。全て未検証（ai_verified:false 相当）。
import type { Role, TempoFeel, VocalType, LoopType, IntroType, EndingType, EnsembleSize } from '../model/types';

export interface Opt<T extends string = string> {
  id: T;
  ja: string;
  en: string;
  plain?: string;
  kb?: string[]; // 関連する統合DB項目ID
}

export const ROLES: Opt<Role>[] = [
  { id: 'lead', ja: '主旋律', en: 'carrying the main melody', plain: '曲の主役のメロディを担当' },
  { id: 'counter', ja: '対旋律', en: 'playing a countermelody', plain: '主旋律に寄り添う第2のメロディ', kb: ['C-08'] },
  { id: 'harmony', ja: '和声・伴奏', en: 'as harmonic accompaniment', plain: '和音やリズムで支える', kb: ['E-09'] },
  { id: 'bass', ja: '低音', en: 'holding the bass line', plain: '一番低い音で土台を作る' },
  { id: 'rhythm', ja: 'リズム・打楽器', en: 'driving the rhythm', plain: '拍やノリを作る' },
  { id: 'pad', ja: '背景・装飾', en: 'adding background color', plain: '空気感やきらめきを足す' },
];
export const roleOpt = (r: Role) => ROLES.find((x) => x.id === r)!;

export const TEMPO_FEELS: (Opt<TempoFeel> & { range: [number, number]; typical: number })[] = [
  { id: 'very_slow', ja: 'とてもゆっくり', en: 'very slow tempo', range: [40, 66], typical: 56, plain: '止まりそうなほど落ち着いた速さ' },
  { id: 'slow', ja: 'ゆっくり', en: 'slow tempo', range: [60, 84], typical: 72, plain: '歩くより少し遅い' },
  { id: 'medium', ja: 'ふつう', en: 'moderate tempo', range: [80, 120], typical: 100, plain: '歩く〜軽く弾む速さ' },
  { id: 'fast', ja: '速め', en: 'fast tempo', range: [116, 160], typical: 136, plain: '走り出すような速さ' },
  { id: 'very_fast', ja: 'とても速い', en: 'very fast tempo', range: [150, 220], typical: 170, plain: '疾走・焦り' },
];
export function tempoFeelFromBpm(bpm: number): TempoFeel {
  if (bpm < 62) return 'very_slow';
  if (bpm < 82) return 'slow';
  if (bpm < 118) return 'medium';
  if (bpm < 155) return 'fast';
  return 'very_fast';
}

export const METERS: Opt[] = [
  { id: '4/4', ja: '4/4拍子', en: '4/4 time', plain: '1・2・3・4 の最も一般的な拍子', kb: ['B-02'] },
  { id: '3/4', ja: '3/4拍子', en: '3/4 waltz time, strong downbeat, two light beats', plain: 'ワルツの「ズン・チャッ・チャッ」', kb: ['B-02'] },
  { id: '2/4', ja: '2/4拍子', en: '2/4 time', plain: '行進曲のような1・2', kb: ['B-02'] },
  { id: '6/8', ja: '6/8拍子', en: '6/8 lilting compound meter', plain: '大きく2つに揺れる（舟・波）', kb: ['B-03'] },
  { id: '12/8', ja: '12/8拍子', en: '12/8 compound meter', plain: 'ゆったり跳ねる4拍の3連', kb: ['B-03'] },
  { id: '9/8', ja: '9/8拍子', en: '9/8 compound meter', plain: '3つずつ3回のまとまり', kb: ['B-03'] },
  { id: '5/4', ja: '5/4拍子', en: '5/4 odd meter', plain: '少し落ち着かない5拍', kb: ['B-04'] },
  { id: '7/8', ja: '7/8拍子', en: '7/8 odd meter, 2+2+3 grouping', plain: '民族舞曲などのつまずくような拍', kb: ['B-04', 'NWT-025'] },
  { id: 'free', ja: '拍感なし（自由）', en: 'free time, no clear pulse', plain: '拍をはっきりさせない（アンビエント等）' },
];
export const beatsPerBar = (meter?: string): number | null => {
  if (!meter || meter === 'free') return null;
  const m = meter.match(/^(\d+)\/(\d+)$/);
  if (!m) return null;
  const n = +m[1];
  const d = +m[2];
  // 複合拍子は付点4分を1拍として扱わず、BPMは記譜の拍（分母）に対する値として概算
  return d === 8 ? n / 2 : n; // 8分系は4分音符換算
};

export const TONICS = ['C', 'C♯/D♭', 'D', 'E♭', 'E', 'F', 'F♯/G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
export const MODES: Opt[] = [
  { id: 'major', ja: '長調（メジャー）', en: 'major', plain: '明るく安定した響きとされやすい（文脈次第）', kb: ['A-01'] },
  { id: 'minor', ja: '短調（マイナー）', en: 'minor', plain: '暗さ・哀しさと結び付けられやすい（文脈次第）', kb: ['A-02'] },
  { id: 'harmonic_minor', ja: '和声的短音階', en: 'harmonic minor', plain: '劇的・異国的な緊張', kb: ['A-03'] },
  { id: 'melodic_minor', ja: '旋律的短音階', en: 'melodic minor', kb: ['A-04'] },
  { id: 'dorian', ja: 'ドリア旋法', en: 'Dorian mode', plain: '短調寄りだが少し明るさが残る（慣習的連想）', kb: ['A-05'] },
  { id: 'phrygian', ja: 'フリギア旋法', en: 'Phrygian mode', plain: '暗く緊迫・異国的（慣習的連想）', kb: ['A-05'] },
  { id: 'lydian', ja: 'リディア旋法', en: 'Lydian mode', plain: '浮遊感・幻想（慣習的連想）', kb: ['A-05'] },
  { id: 'mixolydian', ja: 'ミクソリディア旋法', en: 'Mixolydian mode', plain: '長調寄りで素朴・ロック的（慣習的連想）', kb: ['A-05'] },
  { id: 'aeolian', ja: 'エオリア旋法', en: 'Aeolian mode', kb: ['A-05'] },
  { id: 'locrian', ja: 'ロクリア旋法', en: 'Locrian mode', kb: ['A-05'] },
  { id: 'pentatonic', ja: '五音音階（ペンタトニック）', en: 'pentatonic scale', kb: ['A-06'] },
  { id: 'yonanuki', ja: 'ヨナ抜き音階', en: 'Japanese yonanuki pentatonic', plain: '童謡・演歌などで知られる5音', kb: ['A-07'] },
  { id: 'miyakobushi', ja: '都節（陰旋法）', en: 'miyako-bushi (in) scale', kb: ['NWT-003'] },
  { id: 'ryukyu', ja: '琉球音階', en: 'Ryukyu scale', kb: ['NWT-005'] },
  { id: 'whole_tone', ja: '全音音階', en: 'whole-tone scale', plain: '夢・異世界のような浮遊', kb: [] },
  { id: 'blues', ja: 'ブルース音階', en: 'blues scale', kb: [] },
];

export const VOCAL_TYPES: Opt<VocalType>[] = [
  { id: 'instrumental', ja: '完全なインストゥルメンタル（歌なし）', en: 'instrumental, no vocals' },
  { id: 'wordless_voice', ja: '歌詞のない歌声', en: 'wordless vocals, no lyrics', kb: ['TEC-043'] },
  { id: 'wordless_choir', ja: '歌詞のない合唱', en: 'wordless choir, ooh-aah harmonies, no lyrics', kb: ['TEC-043'] },
  { id: 'humming', ja: 'ハミング', en: 'soft humming vocals' },
  { id: 'scat', ja: 'スキャット', en: 'scat singing', kb: ['TEC-038'] },
  { id: 'invented_language', ja: '架空言語による歌唱', en: 'singing in an invented language, phonetic syllables only' },
  { id: 'lyrics', ja: '歌詞のある曲', en: 'vocals with lyrics' },
];
export const VOICE_QUALITIES: Opt[] = [
  { id: 'clear', ja: '透明感のある', en: 'clear, airy vocals' },
  { id: 'breathy', ja: '息まじり・ささやき', en: 'breathy, whispery vocals' },
  { id: 'warm', ja: '温かい', en: 'warm vocals' },
  { id: 'powerful', ja: '力強い', en: 'powerful belted vocals', kb: ['TEC-036'] },
  { id: 'ethereal', ja: '神秘的・浮遊する', en: 'ethereal floating vocals' },
  { id: 'husky', ja: 'ハスキー', en: 'husky vocals' },
  { id: 'operatic', ja: 'クラシカル・声楽的', en: 'operatic bel canto vocals', kb: ['TEC-034'] },
  { id: 'cute', ja: 'かわいらしい', en: 'sweet, light vocals' },
  { id: 'deep', ja: '低く深い', en: 'deep, low vocals' },
];
export const VOICE_RANGES: Opt[] = [
  { id: 'high', ja: '高め', en: 'high register' },
  { id: 'mid', ja: '中くらい', en: 'mid register' },
  { id: 'low', ja: '低め', en: 'low register' },
  { id: 'falsetto', ja: 'ファルセット中心', en: 'falsetto', kb: ['TEC-035'] },
];
export const VOCAL_ENSEMBLES: Opt<'solo' | 'duet' | 'choir'>[] = [
  { id: 'solo', ja: 'ソロ', en: 'solo vocal' },
  { id: 'duet', ja: 'デュエット', en: 'duet vocals' },
  { id: 'choir', ja: '合唱', en: 'choir' },
];
export const LYRIC_LANGS: Opt[] = [
  { id: 'ja', ja: '日本語', en: 'Japanese lyrics' },
  { id: 'en', ja: '英語', en: 'English lyrics' },
  { id: 'mixed', ja: '日英混在', en: 'Japanese and English lyrics' },
  { id: 'other', ja: 'その他（自由入力）', en: '' },
];

export const PURPOSES: Opt[] = [
  { id: 'video_bgm', ja: '動画のBGM', en: 'background music for video' },
  { id: 'game_bgm', ja: 'ゲームのBGM', en: 'video game background music' },
  { id: 'stream', ja: '配信・作業用BGM', en: 'background music for streaming or focus' },
  { id: 'song', ja: '歌もの・オリジナル曲', en: 'original song' },
  { id: 'score', ja: '物語・劇伴', en: 'cinematic underscore' },
  { id: 'theme', ja: 'キャラクター・作品のテーマ曲', en: 'theme music' },
  { id: 'jingle', ja: '短いジングル・効果音楽', en: 'short jingle' },
  { id: 'reading', ja: '朗読・ボイスドラマの背景', en: 'underscore for narration, unobtrusive' },
  { id: 'relax', ja: 'リラックス・睡眠', en: 'relaxing music for rest' },
];

export const ENSEMBLE_SIZES: Opt<EnsembleSize>[] = [
  { id: 'solo', ja: '独奏', en: 'solo' },
  { id: 'small', ja: '小編成', en: 'small ensemble, sparse' },
  { id: 'tutti', ja: '合奏（全員）', en: 'full ensemble, tutti' },
];

export const ENERGY_LABELS = ['', 'とても静か', '静か', 'ふつう', '盛り上がる', '最高潮'];
export const ENERGY_EN = ['', 'very quiet', 'calm', 'moderate energy', 'building intensity', 'climactic peak'];

export const DYNAMICS: Opt[] = [
  { id: 'pp', ja: 'pp（とても弱く）', en: 'pianissimo', kb: ['F-01'] },
  { id: 'p', ja: 'p（弱く）', en: 'soft', kb: ['F-01'] },
  { id: 'mp', ja: 'mp（やや弱く）', en: 'moderately soft', kb: ['F-01'] },
  { id: 'mf', ja: 'mf（やや強く）', en: 'moderately loud', kb: ['F-01'] },
  { id: 'f', ja: 'f（強く）', en: 'loud', kb: ['F-01'] },
  { id: 'ff', ja: 'ff（とても強く）', en: 'fortissimo', kb: ['F-01'] },
  { id: 'cresc', ja: 'だんだん強く', en: 'crescendo', kb: ['F-02'] },
  { id: 'dim', ja: 'だんだん弱く', en: 'diminuendo', kb: ['F-02'] },
];
export const DENSITIES: Opt[] = [
  { id: 'sparse', ja: 'まばら', en: 'sparse' },
  { id: 'medium', ja: 'ふつう', en: 'moderate density' },
  { id: 'dense', ja: '細かく密', en: 'dense, busy' },
];
export const RANGES: Opt[] = [
  { id: 'low', ja: '低音域', en: 'low register' },
  { id: 'mid', ja: '中音域', en: 'mid register' },
  { id: 'high', ja: '高音域', en: 'high register' },
  { id: 'wide', ja: '広い音域', en: 'wide range' },
];

export const TRANSITIONS: Opt[] = [
  { id: 'auto', ja: 'おまかせ', en: '', plain: '接続方法を指定しない（設計エンジン・生成AIに任せる）' },
  { id: 'accel', ja: '徐々にテンポを上げる（アッチェレランド）', en: 'gradual accelerando into', plain: 'だんだん速くして次へ', kb: ['B-11'] },
  { id: 'rit', ja: '徐々にテンポを落とす（リタルダンド）', en: 'gradual ritardando into', plain: 'だんだん遅くして次へ', kb: ['B-11'] },
  { id: 'cresc', ja: 'クレッシェンド', en: 'crescendo into', plain: 'だんだん大きくして次へ', kb: ['F-02'] },
  { id: 'dim', ja: 'ディミヌエンド', en: 'diminuendo into', plain: 'だんだん小さくして次へ', kb: ['F-02'] },
  { id: 'add', ja: '楽器を順次追加する（レイヤリング）', en: 'instruments enter one by one into', plain: '1つずつ楽器が加わる', kb: ['E-06'] },
  { id: 'remove', ja: '楽器を順次減らす', en: 'instruments drop out one by one into', plain: '1つずつ楽器が抜ける', kb: ['E-06'] },
  { id: 'cut', ja: '突然切り替える', en: 'sudden cut into', plain: '前触れなくパッと変わる' },
  { id: 'silence', ja: '静寂を挟む（ブレイク）', en: 'a moment of silence before', plain: '一瞬音を止めてから次へ' },
  { id: 'handoff', ja: '主旋律を受け渡す', en: 'melody handed over into', plain: 'メロディ担当の楽器が交代する', kb: ['C-10'] },
  { id: 'reprise', ja: '同じ旋律を異なる編曲で再現する', en: 'same theme reorchestrated in', plain: '同じメロディを別の楽器・雰囲気で', kb: ['C-07', 'D-05'] },
  { id: 'smooth', ja: '自然につなぐ', en: 'smooth transition into', plain: '境目を目立たせない' },
];

export const LOOP_TYPES: Opt<LoopType>[] = [
  { id: 'none', ja: 'ループなし', en: '' },
  { id: 'full', ja: '楽曲全体のシームレスループ', en: 'seamless loop, ends where it begins, same key and tempo' },
  { id: 'after_intro', ja: 'イントロ後のメイン部分のみループ', en: 'intro followed by a seamlessly looping main section' },
  { id: 'range', ja: '任意の連続区間をループ', en: 'designated sections loop seamlessly' },
  { id: 'ambient', ja: '環境音・アンビエント型', en: 'ambient, evolving loop without a clear ending' },
];
export const INTRO_TYPES: Opt<IntroType>[] = [
  { id: 'none', ja: 'なし', en: 'no intro, starts immediately' },
  { id: 'short', ja: '短め', en: 'short intro' },
  { id: 'long', ja: '長め', en: 'long atmospheric intro' },
  { id: 'custom', ja: '自由指定（秒）', en: 'intro' },
];
export const ENDING_TYPES: Opt<EndingType>[] = [
  { id: 'no_cadence', ja: '明確な終止なし', en: 'no clear final cadence' },
  { id: 'natural', ja: '自然に終わる', en: 'natural ending' },
  { id: 'fade_out', ja: 'フェードアウト', en: 'fade-out ending' },
  { id: 'grand', ja: '壮大な終止', en: 'grand final cadence' },
  { id: 'lingering', ja: '余韻を残す', en: 'lingering ending with sustained resonance' },
  { id: 'to_start', ja: '冒頭へ自然につなぐ', en: 'ending flows back into the beginning' },
];
export const DURATION_PRESETS = [15, 30, 60, 120, 180, 300];

export interface TemplateDef {
  id: string;
  ja: string;
  sections: { name: string; en: string; energy: number; tag: string }[];
  plain?: string;
}
export const TEMPLATES: TemplateDef[] = [
  { id: 'single', ja: '全編共通', plain: '区間に分けず全体を1つで設計', sections: [{ name: '全編', en: 'Main', energy: 3, tag: 'Verse' }] },
  { id: 'two', ja: '前半・後半', sections: [{ name: '前半', en: 'First half', energy: 2, tag: 'Verse' }, { name: '後半', en: 'Second half', energy: 4, tag: 'Chorus' }] },
  { id: 'aba', ja: 'A・B・A', plain: '三部形式。中間で対比し、最初に戻る', sections: [{ name: 'A', en: 'A section', energy: 3, tag: 'Verse' }, { name: 'B', en: 'B section (contrast)', energy: 4, tag: 'Bridge' }, { name: 'A（再現）', en: 'A section return', energy: 3, tag: 'Verse' }] },
  { id: 'arc', ja: '導入・展開・最高潮・終結', sections: [{ name: '導入', en: 'Introduction', energy: 1, tag: 'Intro' }, { name: '展開', en: 'Development', energy: 3, tag: 'Verse' }, { name: '最高潮', en: 'Climax', energy: 5, tag: 'Chorus' }, { name: '終結', en: 'Conclusion', energy: 2, tag: 'Outro' }] },
  { id: 'pop', ja: 'イントロ・Aメロ・Bメロ・サビ・アウトロ', sections: [{ name: 'イントロ', en: 'Intro', energy: 2, tag: 'Intro' }, { name: 'Aメロ', en: 'Verse', energy: 2, tag: 'Verse' }, { name: 'Bメロ', en: 'Pre-Chorus', energy: 3, tag: 'Pre-Chorus' }, { name: 'サビ', en: 'Chorus', energy: 5, tag: 'Chorus' }, { name: 'アウトロ', en: 'Outro', energy: 2, tag: 'Outro' }] },
  { id: 'concerto', ja: '導入・合奏・独奏・合奏・終結', sections: [{ name: '導入', en: 'Introduction', energy: 2, tag: 'Intro' }, { name: '合奏', en: 'Tutti', energy: 4, tag: 'Verse' }, { name: '独奏', en: 'Solo', energy: 2, tag: 'Bridge' }, { name: '合奏（再）', en: 'Tutti return', energy: 5, tag: 'Chorus' }, { name: '終結', en: 'Conclusion', energy: 2, tag: 'Outro' }] },
  { id: 'loop', ja: 'イントロ・ループ本体', sections: [{ name: 'イントロ', en: 'Intro', energy: 2, tag: 'Intro' }, { name: 'ループ本体', en: 'Main loop', energy: 3, tag: 'Verse' }] },
  { id: 'free', ja: '自由構成', plain: '区間1つから自由に追加', sections: [{ name: '区間1', en: 'Section 1', energy: 3, tag: 'Verse' }] },
];

export const STRUCTURE_TAGS = ['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Break', 'Build', 'Drop', 'Instrumental', 'Outro'];

/** 楽器カテゴリ（統合DBの category）→ 演奏技法 subcategory の適合目安（警告用。禁止ではない） */
export const TECH_FAMILY: Record<string, string[]> = {
  擦弦: ['擦弦'],
  撥弦: ['撥弦', 'ギター'],
  ギター: ['撥弦', '電鳴/撥弦'],
  'ギター/ベース': ['撥弦', '電鳴/撥弦', '電鳴'],
  ベース: ['電鳴', '擦弦', '撥弦'],
  ドラム: ['膜鳴/体鳴', '電鳴'],
  打楽器: ['膜鳴', '体鳴', '膜鳴/体鳴'],
  管: ['木管', '木管(金属製)', '金管', '気鳴'],
  金管: ['金管'],
  声: ['声'],
  合唱: ['声'],
  ピアノ: ['鍵盤/弦鳴'],
  '鍵盤/撥弦': ['鍵盤/弦鳴', '鍵盤/撥弦', '撥弦'],
  電子: ['電鳴'],
  '電子/制作': ['電鳴'],
  '尺八/三味線': ['気鳴', '撥弦'],
  'インド声/弦': ['声', '撥弦', '擦弦'],
};
