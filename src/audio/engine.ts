// 試聴エンジン。Tone.js（MIT）を試聴時に遅延読み込みし、初回ロードを重くしない。
// iPhone Safari の制限に対応するため、タップ操作の中で AudioContext を同期的に作成・再開する。
// 別の試聴を始めると前の試聴を止める。自動再生はしない。
import { getKB } from '../data/kb';

export type AudioStatus = 'real' | 'approx' | 'synth' | 'none';
export const STATUS_LABEL: Record<AudioStatus, string> = {
  real: '実音源',
  approx: '近似音源',
  synth: '合成音源',
  none: '試聴未対応',
};
export const STATUS_NOTE: Record<AudioStatus, string> = {
  real: '実際の楽器の録音（VSCO 2 CE、CC0）を短く切り出した音です。',
  approx: '合成で似せたイメージ音です。実際の楽器の録音ではありません。',
  synth: 'シンセサイザー系の楽器を、合成で再現した音です。',
  none: 'ライセンスを確認できた適切な音源がないため、試聴に対応していません（別の楽器の音で代用しません）。',
};

export interface InsAudio {
  status: AudioStatus;
  label?: string;
  sample?: string;
  synth?: string;
  baseMidi?: number;
  percussive?: boolean;
  rhythmKit?: string[];
}
export function instrumentAudio(insId?: string): InsAudio {
  if (!insId) return { status: 'none' };
  const a = getKB().audio?.instruments?.[insId];
  return a ? a : { status: 'none' };
}

// ---------- 状態通知 ----------
type Listener = (s: { playing: string | null; loading: boolean; step?: number; error?: string }) => void;
const listeners = new Set<Listener>();
let cur: { playing: string | null; loading: boolean; step?: number; error?: string } = { playing: null, loading: false };
function emit(p: Partial<typeof cur>) {
  cur = { ...cur, ...p };
  for (const l of listeners) l(cur);
}
export function subscribeAudio(l: Listener) {
  listeners.add(l);
  l(cur);
  return () => {
    listeners.delete(l);
  };
}

// ---------- コンテキスト ----------
let nativeCtx: AudioContext | null = null;
let ToneMod: typeof import('tone') | null = null;
let master: any = null;
let volume = 0.7;

/** タップ（クリック）ハンドラーの中で同期的に呼ぶこと */
export function unlockAudio() {
  try {
    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    if (!nativeCtx) nativeCtx = new AC({ latencyHint: 'interactive' });
    // Safari 17+：消音スイッチの影響を受けにくい再生セッションにする（対応ブラウザのみ）
    try {
      const nav: any = navigator;
      if (nav.audioSession) nav.audioSession.type = 'playback';
    } catch {}
    if (nativeCtx.state !== 'running') nativeCtx.resume();
    const buf = nativeCtx.createBuffer(1, 1, 22050);
    const src = nativeCtx.createBufferSource();
    src.buffer = buf;
    src.connect(nativeCtx.destination);
    src.start(0);
  } catch {}
}

async function tone() {
  if (!ToneMod) {
    ToneMod = await import('tone');
    if (nativeCtx) ToneMod.setContext(nativeCtx);
    const lim = new ToneMod.Limiter(-3).toDestination();
    master = new ToneMod.Gain(volume).connect(lim);
  }
  await ToneMod.start();
  return ToneMod;
}
export function setVolume(v: number) {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.rampTo(volume, 0.05);
}

// ---------- 音源 ----------
const samplers = new Map<string, any>();
const midiToNote = (m: number) => {
  const n = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][m % 12];
  return `${n}${Math.floor(m / 12) - 1}`;
};
async function sampler(key: string) {
  const T = await tone();
  if (samplers.has(key)) return samplers.get(key);
  const s = getKB().audio.samples[key];
  if (!s?.notes) throw new Error(`音源 ${key} がありません`);
  const urls: Record<string, string> = {};
  for (const [midi, file] of Object.entries(s.notes)) urls[midiToNote(+midi)] = file as string;
  const smp = await new Promise<any>((res, rej) => {
    const x = new T.Sampler({ urls, baseUrl: './', release: 0.6, onload: () => res(x), onerror: (e: any) => rej(e) }).connect(master);
  });
  samplers.set(key, smp);
  return smp;
}
let percPlayers: any = null;
async function perc() {
  const T = await tone();
  if (percPlayers) return percPlayers;
  const hits = getKB().audio.samples.perc.hits as Record<string, string>;
  percPlayers = await new Promise<any>((res, rej) => {
    const x = new T.Players(Object.fromEntries(Object.entries(hits).map(([k, f]) => [k, './' + f])), { onload: () => res(x), onerror: (e: any) => rej(e) }).connect(master);
  });
  return percPlayers;
}
const synths = new Map<string, any>();
async function synth(kind: string) {
  const T = await tone();
  if (synths.has(kind)) return synths.get(kind);
  let s: any;
  switch (kind) {
    case 'epiano':
      s = new T.PolySynth(T.FMSynth, { harmonicity: 3.01, modulationIndex: 12, envelope: { attack: 0.002, decay: 1.2, sustain: 0.2, release: 1 }, modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0.1, release: 0.5 }, volume: -10 } as any);
      break;
    case 'organ':
      s = new T.PolySynth(T.Synth, { oscillator: { type: 'custom', partials: [1, 0.9, 0.6, 0.0, 0.45, 0.0, 0.0, 0.3] }, envelope: { attack: 0.01, decay: 0.05, sustain: 0.95, release: 0.08 }, volume: -14 } as any);
      break;
    case 'theremin': {
      const vib = new T.Vibrato(5.5, 0.15);
      s = new T.MonoSynth({ oscillator: { type: 'sine' }, portamento: 0.12, envelope: { attack: 0.15, decay: 0.1, sustain: 0.9, release: 0.6 }, filterEnvelope: { attack: 0.01, baseFrequency: 2000, octaves: 0 }, volume: -8 } as any);
      s.connect(vib);
      vib.connect(master);
      synths.set(kind, s);
      return s;
    }
    case 'analog':
      s = new T.PolySynth(T.MonoSynth, { oscillator: { type: 'sawtooth' }, filter: { Q: 2, type: 'lowpass' }, filterEnvelope: { attack: 0.01, decay: 0.3, sustain: 0.3, release: 0.4, baseFrequency: 300, octaves: 3.5 }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.6, release: 0.4 }, volume: -16 } as any);
      break;
    case 'fm':
      s = new T.PolySynth(T.FMSynth, { harmonicity: 1.5, modulationIndex: 6, envelope: { attack: 0.005, decay: 0.6, sustain: 0.3, release: 0.8 }, volume: -12 } as any);
      break;
    case 'pad':
      s = new T.PolySynth(T.AMSynth, { harmonicity: 1.01, envelope: { attack: 0.8, decay: 0.5, sustain: 0.8, release: 2 }, volume: -14 } as any);
      break;
    case 'kit': {
      const kick = new T.MembraneSynth({ pitchDecay: 0.04, octaves: 6, envelope: { attack: 0.001, decay: 0.35, sustain: 0 }, volume: -4 } as any).connect(master);
      const snare = new T.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.16, sustain: 0 }, volume: -12 } as any).connect(master);
      const hat = new T.MetalSynth({ envelope: { attack: 0.001, decay: 0.06, release: 0.01 }, harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5, volume: -26 } as any).connect(master);
      s = { kick, snare, hat };
      synths.set(kind, s);
      return s;
    }
    default:
      throw new Error('unknown synth ' + kind);
  }
  s.connect(master);
  synths.set(kind, s);
  return s;
}

// ---------- 再生 ----------
export interface NoteEv {
  t: number; // 開始（秒、相対）
  midi?: number[];
  dur: number;
  vel?: number;
  hit?: string; // 打楽器名（perc players / kit）
}
export interface Voice {
  kind: 'sampler' | 'synth' | 'perc' | 'kit';
  key: string; // sampler key or synth kind
}
export interface Variant {
  label: string;
  voice: Voice;
  events: NoteEv[];
  length: number; // 秒
}

let token = 0;
export async function playVariants(id: string, variants: Variant[], gap = 0.6) {
  const my = ++token;
  stop();
  emit({ playing: id, loading: true, error: undefined, step: 0 });
  try {
    const T = await tone();
    const voices = new Map<string, any>();
    for (const v of variants) {
      const k = `${v.voice.kind}:${v.voice.key}`;
      if (voices.has(k)) continue;
      if (v.voice.kind === 'sampler') voices.set(k, await sampler(v.voice.key));
      else if (v.voice.kind === 'perc') voices.set(k, await perc());
      else if (v.voice.kind === 'kit') voices.set(k, await synth('kit'));
      else voices.set(k, await synth(v.voice.key));
    }
    if (my !== token) return;
    emit({ loading: false });
    const tr = T.getTransport();
    tr.cancel();
    tr.stop();
    tr.position = 0;
    let offset = 0;
    variants.forEach((v, i) => {
      const inst = voices.get(`${v.voice.kind}:${v.voice.key}`);
      tr.schedule(() => emit({ step: i }), offset);
      for (const e of v.events) {
        tr.schedule((time: number) => {
          try {
            if (v.voice.kind === 'perc') {
              const p = inst.player(e.hit!);
              p.volume.value = T.gainToDb(e.vel ?? 0.8);
              p.start(time);
            } else if (v.voice.kind === 'kit') {
              const d = inst[e.hit!];
              if (e.hit === 'kick') d.triggerAttackRelease('C1', e.dur, time, e.vel ?? 0.9);
              else d.triggerAttackRelease(e.dur, time, e.vel ?? 0.7);
            } else {
              const notes = (e.midi || []).map((m) => T.Frequency(m, 'midi').toNote());
              if (v.voice.key === 'theremin' && notes.length === 1) inst.triggerAttackRelease(notes[0], e.dur, time, e.vel ?? 0.8);
              else inst.triggerAttackRelease(notes, e.dur, time, e.vel ?? 0.75);
            }
          } catch {}
        }, offset + e.t);
      }
      offset += v.length + gap;
    });
    tr.schedule(() => {
      if (my === token) emit({ playing: null, step: undefined });
    }, offset + 1.2);
    tr.start('+0.05');
  } catch (e: any) {
    if (my === token) emit({ playing: null, loading: false, error: '音源を読み込めませんでした（通信状況を確認してください）' });
  }
}

export function stop() {
  if (!ToneMod) {
    emit({ playing: null, loading: false, step: undefined });
    return;
  }
  const tr = ToneMod.getTransport();
  tr.cancel();
  tr.stop();
  for (const s of samplers.values()) s.releaseAll?.();
  for (const s of synths.values()) {
    if (s.releaseAll) s.releaseAll();
    else if (s.triggerRelease) s.triggerRelease();
  }
  percPlayers?.stopAll?.();
  emit({ playing: null, loading: false, step: undefined });
}
export function stopAudio() {
  token++;
  stop();
}
