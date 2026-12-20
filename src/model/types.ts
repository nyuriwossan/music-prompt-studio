// 共通楽曲設計データモデル（特定の音楽生成AIに依存しない）
// おまかせ / 指定なし / なし / 継承 を内部で区別する。

export type FieldMode = 'auto' | 'unset' | 'none' | 'set' | 'inherit';

/** 設定項目。m: モード、v: 値、off: 一時無効化（値は保持するが出力しない） */
export interface Field<T> {
  m: FieldMode;
  v?: T;
  off?: boolean;
}

/** 統合DB項目への参照、または自由入力。id が無いものは自由入力。 */
export interface Ref {
  id?: string;
  text: string;
  en?: string;
}

export type Role = 'lead' | 'counter' | 'harmony' | 'bass' | 'rhythm' | 'pad';
export type UiMode = 'easy' | 'detail' | 'expert';
export type TempoFeel = 'very_slow' | 'slow' | 'medium' | 'fast' | 'very_fast';
export type VocalType =
  | 'instrumental'
  | 'wordless_voice'
  | 'wordless_choir'
  | 'humming'
  | 'scat'
  | 'invented_language'
  | 'lyrics';
export type VocalEnsemble = 'solo' | 'duet' | 'choir';
export type LoopType = 'none' | 'full' | 'after_intro' | 'range' | 'ambient';
export type IntroType = 'none' | 'short' | 'long' | 'custom';
export type EndingType = 'no_cadence' | 'natural' | 'fade_out' | 'grand' | 'lingering' | 'to_start';
export type EnsembleSize = 'solo' | 'small' | 'tutti';

export interface KeySpec {
  tonic?: string; // C, D♭ ... 未指定可
  mode: string; // major, minor, dorian ... vocab.MODES の id
}

export interface InstrumentSettings {
  technique?: Ref[];
  range?: string; // low / mid / high / wide / 自由
  dynamics?: string; // pp..ff
  density?: string; // sparse / medium / dense
  rhythm?: string; // 自由記述
  free?: string;
}

export interface Track {
  id: string;
  instrument: Ref;
  role: Role;
  settings: InstrumentSettings;
}

export interface Cell {
  state: 'play' | 'rest';
  role?: Role; // 区間ごとの役割（未設定=トラックの役割）
  settings?: InstrumentSettings;
}

export interface SectionLength {
  mode: 'auto' | 'sec' | 'bars' | 'ratio';
  value?: number;
}

export interface SectionSettings {
  bpm: Field<number>;
  tempoFeel: Field<TempoFeel>;
  emotions: Field<Ref[]>;
  energy: Field<number>; // 1..5 盛り上がり
  dynamics: Field<string>;
  vocal: Field<'on' | 'off' | 'choir'>;
  meter: Field<string>;
  key: Field<KeySpec>;
  chords: Field<string>;
  techniques: Field<Ref[]>;
  production: Field<Ref[]>;
  ensemble: Field<EnsembleSize>;
  free: Field<string>;
}

export interface Section {
  id: string;
  name: string;
  length: SectionLength;
  s: SectionSettings;
  /** 次の区間への接続方法 */
  transition: Field<string>;
  /** 区間ごとの歌詞（歌詞のある曲のとき） */
  lyrics?: string;
  /** 構成タグ（Intro/Verse/Chorus 等。未指定なら区間名から推定） */
  tag?: string;
  /** 独奏設定前の状態（復元用） */
  soloBackup?: Record<string, Cell | null>;
}

export interface VocalSettings {
  type: Field<VocalType>;
  voice: Field<string>; // 声質
  range: Field<string>; // 声域
  gender: Field<'female' | 'male' | 'mixed'>;
  ensemble: Field<VocalEnsemble>;
  techniques: Field<Ref[]>;
  language: Field<string>;
  lyrics: string;
  useStructureTags: boolean;
}

export interface GlobalSettings {
  title: string;
  purpose: Field<Ref[]>;
  emotions: Field<Ref[]>;
  scene: Field<Ref[]>; // 情景（WLD 前半 + 自由）
  world: Field<Ref[]>; // 世界観（WLD 後半 + 自由）
  usage: Field<Ref[]>; // 使用場面（SCN）
  character: Field<Ref[]>;
  genres: Field<Ref[]>;
  ensembleRefs: Field<Ref[]>;
  tempoFeel: Field<TempoFeel>;
  bpm: Field<number>;
  meter: Field<string>;
  key: Field<KeySpec>;
  scales: Field<Ref[]>;
  harmony: Field<string>; // コード進行（自由記述 or 定番）
  harmonyRefs: Field<Ref[]>;
  modulation: Field<string>;
  melody: Field<Ref[]>;
  rhythm: Field<Ref[]>;
  articulation: Field<Ref[]>;
  dynamics: Field<Ref[]>;
  techniques: Field<Ref[]>;
  production: Field<Ref[]>;
  form: Field<Ref[]>; // 構成・編曲の理論項目（D/E）
  vocal: VocalSettings;
  structureTemplate: string;
  duration: Field<number>; // 秒
  loop: { type: Field<LoopType>; start?: string; end?: string };
  intro: Field<IntroType>;
  introSec?: number;
  ending: Field<EndingType>;
  exclusions: Ref[];
  free: string;
}

export interface OutputPrefs {
  service: string;
  format: string;
  limits: Record<string, number>;
  sunoInstrumentalLyrics: 'empty' | 'tags';
}

export interface Project {
  format: 'music-prompt-studio/project';
  version: number;
  appVersion: string;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  global: GlobalSettings;
  tracks: Track[];
  sections: Section[];
  /** キー: `${trackId}|${sectionId}` */
  cells: Record<string, Cell>;
  /** ランダム生成で固定する項目 */
  locks: Record<string, boolean>;
  /** 利用者が意図的に採用した警告 */
  acks: Record<string, boolean>;
  output: OutputPrefs;
  /** AIアレンジ相談の設定（保存・復元の対象） */
  consult: ConsultSettings;
}

export type ConsultScope = 'strict' | 'adjust' | 'bold';
export interface ReferenceSong {
  id: string;
  title: string;
  artist: string;
  url: string;
  range: string; // 参考にしたい時間帯・区間
  elements: string[]; // 参考要素ID
  note: string;
}
export interface ConsultSettings {
  scope: ConsultScope;
  purposes: string[];
  otherPurpose: string;
  service: string;
  promptLang: 'en' | 'ja' | 'both';
  fixed: string[]; // 変更禁止にする項目
  references: ReferenceSong[];
  request: string; // 追加要望・生成結果のフィードバック
  attachDirect: boolean;
  attachJson: boolean;
}

export interface Settings {
  mode: UiMode;
  theme: 'auto' | 'light' | 'dark';
  volume: number;
  lastProjectId?: string;
  onboarded: boolean;
}

export type Severity = 'error' | 'warning' | 'info';
export interface Conflict {
  key: string; // ack 用の安定キー
  rule: string; // C1..C8 / X..
  level: Severity;
  msg: string;
  hint?: string;
  target?: string; // 画面名
}
