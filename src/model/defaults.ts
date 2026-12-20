import type { ConsultSettings, Field, Project, Section, SectionSettings, Track, Ref, Role, GlobalSettings } from './types';
import { TEMPLATES } from '../data/vocab';

export const APP_VERSION = '1.0.0';
export const PROJECT_VERSION = 1;

let counter = 0;
export function uid(prefix = 'x'): string {
  counter = (counter + 1) % 1e6;
  const r = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36)}${r}`;
}

export const F = {
  auto: <T>(): Field<T> => ({ m: 'auto' }),
  unset: <T>(): Field<T> => ({ m: 'unset' }),
  none: <T>(): Field<T> => ({ m: 'none' }),
  inherit: <T>(): Field<T> => ({ m: 'inherit' }),
  set: <T>(v: T): Field<T> => ({ m: 'set', v }),
};

/** 出力に効く値か（指定あり・無効化されていない） */
export const isSet = <T>(f?: Field<T>): f is Field<T> & { v: T } =>
  !!f && f.m === 'set' && !f.off && f.v !== undefined && !(Array.isArray(f.v) && f.v.length === 0) && f.v !== '';
export const isNone = (f?: Field<unknown>) => !!f && f.m === 'none' && !f.off;
export const isAuto = (f?: Field<unknown>) => !f || f.m === 'auto';

export function defaultSectionSettings(energy = 3): SectionSettings {
  return {
    bpm: F.inherit(),
    tempoFeel: F.inherit(),
    emotions: F.inherit(),
    energy: F.set(energy),
    dynamics: F.inherit(),
    vocal: F.inherit(),
    meter: F.inherit(),
    key: F.inherit(),
    chords: F.inherit(),
    techniques: F.inherit(),
    production: F.inherit(),
    ensemble: F.auto(),
    free: F.inherit(),
  };
}

export function newSection(name: string, energy = 3): Section {
  return { id: uid('sec'), name, length: { mode: 'auto' }, s: defaultSectionSettings(energy), transition: F.auto() };
}

export function sectionsFromTemplate(templateId: string): Section[] {
  const t = TEMPLATES.find((x) => x.id === templateId) || TEMPLATES[0];
  return t.sections.map((s) => newSection(s.name, s.energy));
}

export function newTrack(instrument: Ref, role: Role): Track {
  return { id: uid('trk'), instrument, role, settings: {} };
}

export function defaultGlobal(): GlobalSettings {
  return {
    title: '',
    purpose: F.auto(),
    emotions: F.auto(),
    scene: F.auto(),
    world: F.auto(),
    usage: F.auto(),
    character: F.auto(),
    genres: F.auto(),
    ensembleRefs: F.auto(),
    tempoFeel: F.auto(),
    bpm: F.auto(),
    meter: F.auto(),
    key: F.auto(),
    scales: F.auto(),
    harmony: F.auto(),
    harmonyRefs: F.auto(),
    modulation: F.auto(),
    melody: F.auto(),
    rhythm: F.auto(),
    articulation: F.auto(),
    dynamics: F.auto(),
    techniques: F.auto(),
    production: F.auto(),
    form: F.auto(),
    vocal: {
      type: F.auto(),
      voice: F.auto(),
      range: F.auto(),
      gender: F.auto(),
      ensemble: F.auto(),
      techniques: F.auto(),
      language: F.auto(),
      lyrics: '',
      useStructureTags: true,
    },
    structureTemplate: 'single',
    duration: F.auto(),
    loop: { type: F.auto() },
    intro: F.auto(),
    ending: F.auto(),
    exclusions: [],
    free: '',
  };
}

export function defaultConsult(): ConsultSettings {
  return { scope: 'adjust', purposes: ['coherence', 'prompt'], otherPurpose: '', service: 'suno', promptLang: 'en', fixed: [], references: [], request: '', attachDirect: true, attachJson: false };
}

export function createProject(name = '新しい楽曲'): Project {
  const now = new Date().toISOString();
  return {
    format: 'music-prompt-studio/project',
    version: PROJECT_VERSION,
    appVersion: APP_VERSION,
    id: uid('prj'),
    name,
    createdAt: now,
    updatedAt: now,
    global: defaultGlobal(),
    tracks: [],
    sections: sectionsFromTemplate('single'),
    cells: {},
    locks: {},
    acks: {},
    output: { service: 'suno', format: 'service', limits: {}, sunoInstrumentalLyrics: 'empty' },
    consult: defaultConsult(),
  };
}

export const cellKey = (trackId: string, sectionId: string) => `${trackId}|${sectionId}`;
