import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { loadTestKB, ROOT } from './helpers';
import { searchItems, refFromItem, type KB } from '../../src/data/kb';
import { createProject, F, cellKey } from '../../src/model/defaults';
import * as ops from '../../src/model/ops';
import { hiddenActive } from '../../src/model/modes';
import { computeTime } from '../../src/model/time';
import { migrateProject, exportProject } from '../../src/model/migrate';
import { sampleA, sampleB, sampleC, projectFromPreset } from '../../src/model/samples';
import { checkConflicts } from '../../src/engine/conflicts';
import { generate, buildDesign, SERVICES, FORMATS } from '../../src/engine/prompt';
import { recommend, applyProposal } from '../../src/engine/recommend';
import { randomize, seeded } from '../../src/engine/random';
import type { Project } from '../../src/model/types';

let kb: KB;
beforeAll(() => {
  kb = loadTestKB();
});
const R = (id: string) => refFromItem(kb.byId.get(id)!);
const orphanCells = (p: Project) => {
  const t = new Set(p.tracks.map((x) => x.id));
  const s = new Set(p.sections.map((x) => x.id));
  return Object.keys(p.cells).filter((k) => {
    const [a, b] = k.split('|');
    return !t.has(a) || !s.has(b);
  });
};

describe('統合データ', () => {
  it('データ検証スクリプト（Schema・ID重複・参照整合性）が合格する', () => {
    const out = execSync('node scripts/validate-data.mjs', { cwd: ROOT }).toString();
    expect(out).toContain('PASS');
  });
  it('499項目・96楽器を読み込む', () => {
    expect(kb.items.length).toBe(499);
    expect(kb.byType.instrument.length).toBe(96);
    expect(kb.presets.length).toBe(24);
    expect(kb.relations.length).toBe(1292);
  });
  it('全96楽器をトラックとして選択できる', () => {
    const p = createProject();
    for (const it of kb.byType.instrument) ops.addTrack(p, refFromItem(it), ops.roleFromKB(it.roles));
    expect(p.tracks.length).toBe(96);
    expect(new Set(p.tracks.map((t) => t.instrument.id)).size).toBe(96);
  });
  it('日本語・英語・別名・感覚語で検索できる', () => {
    expect(searchItems(kb, 'ヴァイオリン', { types: ['instrument'] })[0].id).toBe('INS-001');
    expect(searchItems(kb, 'violin', { types: ['instrument'] })[0].id).toBe('INS-001');
    expect(searchItems(kb, '馬頭琴', { types: ['instrument'] })[0].id).toBe('INS-035');
    expect(searchItems(kb, '重厚', { types: ['instrument'] }).map((x) => x.id)).toContain('INS-004');
    expect(searchItems(kb, 'キラキラ', { types: ['instrument'] }).length).toBeGreaterThan(0);
    expect(searchItems(kb, '透明感', { types: ['instrument'] }).length).toBeGreaterThan(0);
    expect(searchItems(kb, '素朴', { types: ['instrument'] }).length).toBeGreaterThan(0);
  });
  it('試聴の実音源ファイルがすべて存在し、収録のない楽器を実音源扱いしない', () => {
    const a = kb.audio;
    const real = Object.entries<any>(a.instruments).filter(([, v]) => v.status === 'real');
    expect(real.length).toBe(21);
    for (const [, v] of real) {
      const s = a.samples[v.sample];
      for (const f of Object.values<string>(s.notes || s.hits)) expect(fs.existsSync(path.join(ROOT, 'public', f))).toBe(true);
    }
    for (const id of ['INS-015', 'INS-045', 'INS-006', 'INS-096', 'INS-019']) expect(a.instruments[id]).toBeUndefined();
  });
});

describe('楽器トラック・区間の操作（関連データの整合性）', () => {
  it('追加・複製・並べ替え・削除で演奏状態が壊れない', () => {
    const p = createProject();
    ops.applyTemplate(p, 'arc');
    const a = ops.addTrack(p, R('INS-005'), 'harmony');
    const b = ops.addTrack(p, R('INS-054'), 'lead');
    ops.setCell(p, b.id, p.sections[0].id, { state: 'rest' });
    const c = ops.duplicateTrack(p, b.id)!;
    expect(ops.getCell(p, c.id, p.sections[0].id).state).toBe('rest');
    ops.moveTrack(p, c.id, -2);
    expect(p.tracks[0].id).toBe(c.id);
    ops.removeTrack(p, b.id);
    expect(orphanCells(p)).toEqual([]);
    const s2 = ops.duplicateSection(p, p.sections[0].id)!;
    expect(ops.getCell(p, c.id, s2.id).state).toBe('rest');
    ops.moveSection(p, s2.id, 2);
    expect(p.sections[3].id).toBe(s2.id);
    ops.removeSection(p, p.sections[0].id);
    expect(orphanCells(p)).toEqual([]);
    expect(ops.getCell(p, a.id, s2.id).state).toBe('play');
  });
  it('最後の区間は削除できない', () => {
    const p = createProject();
    expect(ops.removeSection(p, p.sections[0].id)).toBe(false);
  });
  it('独奏設定は他を休止し、復元で元に戻る', () => {
    const p = createProject();
    ops.applyTemplate(p, 'two');
    const s = p.sections[0].id;
    const a = ops.addTrack(p, R('INS-083'), 'lead');
    const b = ops.addTrack(p, R('INS-003'), 'bass');
    const c = ops.addTrack(p, R('INS-001'), 'counter');
    ops.setCell(p, c.id, s, { state: 'rest' });
    const before = structuredClone(p.cells);
    ops.setSolo(p, s, b.id);
    expect(ops.playingTracks(p, s).map((t) => t.id)).toEqual([b.id]);
    expect(ops.effectiveRole(p, p.tracks[1], s)).toBe('lead');
    ops.restoreBackup(p, s);
    expect(p.cells).toEqual(before);
    expect(a).toBeTruthy();
  });
  it('主旋律の受け渡し', () => {
    const p = createProject();
    const s = p.sections[0].id;
    const w = ops.addTrack(p, R('INS-054'), 'lead');
    const v = ops.addTrack(p, R('INS-001'), 'harmony');
    ops.handoffLead(p, s, v.id, 'rest');
    expect(ops.sectionLeads(p, s).map((t) => t.id)).toEqual([v.id]);
    expect(ops.getCell(p, w.id, s).state).toBe('rest');
  });
  it('区間ごとの役割変更・前区間コピー・継承の上書きと解除', () => {
    const p = createProject();
    ops.applyTemplate(p, 'aba');
    const t = ops.addTrack(p, R('INS-083'), 'lead');
    const [s1, s2] = p.sections;
    ops.setCell(p, t.id, s1.id, { role: 'bass' });
    s1.s.bpm = F.set(90);
    ops.copyFromPrevious(p, s2.id);
    expect(ops.effectiveRole(p, t, s2.id)).toBe('bass');
    expect(p.sections[1].s.bpm.v).toBe(90);
    ops.clearOverride(p, s2.id, 'bpm');
    expect(p.sections[1].s.bpm.m).toBe('inherit');
  });
  it('テンプレート変更で演奏状態を可能な範囲で引き継ぐ', () => {
    const p = createProject();
    ops.applyTemplate(p, 'two');
    const t = ops.addTrack(p, R('INS-083'), 'lead');
    ops.setCell(p, t.id, p.sections[1].id, { state: 'rest' });
    ops.applyTemplate(p, 'pop');
    expect(p.sections.length).toBe(5);
    expect(ops.getCell(p, t.id, p.sections[1].id).state).toBe('rest');
    expect(orphanCells(p)).toEqual([]);
  });
});

describe('モード', () => {
  it('非表示の上位設定を検出し、無効化すると出力から外れ、初期化できる', () => {
    const p = createProject();
    p.global.meter = F.set('3/4');
    p.global.key = F.set({ tonic: 'D', mode: 'minor' });
    const h = hiddenActive(p, 'easy');
    expect(h.map((x) => x.id)).toEqual(expect.arrayContaining(['global.meter', 'global.key']));
    expect(hiddenActive(p, 'expert').length).toBe(0);
    const styles = () => generate(kb, p)('suno', 'service').fields.find((f) => f.key === 'styles')!.text;
    expect(styles()).toContain('3/4');
    h.find((x) => x.id === 'global.meter')!.disable(p);
    expect(styles()).not.toContain('3/4');
    expect(p.global.meter.v).toBe('3/4');
    h.find((x) => x.id === 'global.key')!.reset(p);
    expect(p.global.key.m).toBe('auto');
  });
});

describe('楽曲時間', () => {
  it('BPM・拍子・小節数から概算し、割合超過・全体超過を検出する', () => {
    const p = createProject();
    ops.applyTemplate(p, 'two');
    p.global.bpm = F.set(120);
    p.global.meter = F.set('4/4');
    p.sections[0].length = { mode: 'bars', value: 8 };
    expect(computeTime(p).sections[0].sec).toBeCloseTo(16);
    p.global.duration = F.set(20);
    p.sections[1].length = { mode: 'sec', value: 30 };
    expect(computeTime(p).issues.map((i) => i.code)).toContain('OVER_TOTAL');
    p.sections[0].length = { mode: 'ratio', value: 80 };
    p.sections[1].length = { mode: 'ratio', value: 40 };
    expect(computeTime(p).issues.map((i) => i.code)).toContain('RATIO_OVER');
  });
});

describe('矛盾チェック', () => {
  const codes = (p: Project) => checkConflicts(kb, p).map((c) => `${c.level}:${c.rule}`);
  it('C1 インストと歌詞・合唱はエラー', () => {
    const p = createProject();
    p.global.vocal.type = F.set('instrumental');
    p.global.vocal.lyrics = 'ラララ';
    ops.addTrack(p, R('INS-096'), 'pad');
    expect(codes(p).filter((x) => x === 'error:C1').length).toBe(2);
  });
  it('C2 指定と除外の衝突はエラー', () => {
    const p = createProject();
    ops.addTrack(p, R('INS-009'), 'lead');
    p.global.exclusions = [R('INS-009')];
    expect(codes(p)).toContain('error:C2');
  });
  it('C4 テンポ矛盾は警告、ループとフェードアウトは警告', () => {
    const p = createProject();
    p.global.bpm = F.set(60);
    p.global.tempoFeel = F.set('very_fast');
    p.global.loop.type = F.set('full');
    p.global.ending = F.set('fade_out');
    const c = checkConflicts(kb, p);
    expect(c.some((x) => x.rule === 'C4' && x.level === 'warning')).toBe(true);
    expect(c.some((x) => x.key === 'X:loop_fade')).toBe(true);
  });
  it('主旋律担当の休止・独奏と複数楽器・技法の不適合を検出（禁止はしない）', () => {
    const p = createProject();
    const s = p.sections[0];
    const t = ops.addTrack(p, R('INS-083'), 'lead');
    ops.addTrack(p, R('INS-003'), 'bass');
    ops.setCell(p, t.id, s.id, { state: 'rest' });
    s.s.ensemble = F.set('solo');
    ops.setCell(p, t.id, s.id, { state: 'play' });
    t.settings.technique = [R('TEC-006')];
    const c = checkConflicts(kb, p);
    expect(c.some((x) => x.rule === 'C3')).toBe(true);
    expect(c.some((x) => x.key.startsWith('X:tech'))).toBe(true);
    ops.setCell(p, t.id, s.id, { state: 'rest' });
    expect(checkConflicts(kb, p).some((x) => x.key.startsWith('X:lead_rest'))).toBe(true);
  });
});

describe('プロンプト変換（統合データ TC-01〜TC-08）', () => {
  it('TC-01 インストBGM：Suno Lyrics空・Excludeに歌声系、Stableは歌詞警告なし、MusicGenは英語', () => {
    const p = createProject();
    p.global.purpose = F.set([{ text: '動画のBGM' }]);
    p.global.vocal.type = F.set('instrumental');
    p.global.exclusions = [{ text: '歌声', en: 'vocals' }];
    const g = generate(kb, p);
    const s = g('suno', 'service');
    expect(s.fields.find((f) => f.key === 'lyrics')!.text).toBe('');
    expect(s.fields.find((f) => f.key === 'exclude')!.text).toMatch(/vocals.*singing.*choir/);
    expect(g('stable', 'service').omitted.some((o) => o.what.startsWith('歌詞'))).toBe(false);
    expect(g('musicgen', 'service').fields[0].text).toMatch(/^[\x00-\x7F]+$/);
  });
  it('TC-02 日本語歌詞は無変換で保持され、Stylesのみ英語', () => {
    const p = createProject();
    p.global.vocal.type = F.set('lyrics');
    p.global.vocal.lyrics = '[Verse]\n星の降る夜に';
    p.global.emotions = F.set([R('EMO-007')]);
    const s = generate(kb, p)('suno', 'service');
    expect(s.fields.find((f) => f.key === 'lyrics')!.text).toContain('星の降る夜に');
    expect(s.fields.find((f) => f.key === 'styles')!.text).toMatch(/^[\x00-\x7F]+$/);
  });
  it('TC-03 文字数超過：P3から削られP0が残り、理由が記録される', () => {
    const p = sampleB(kb);
    p.global.world = F.set([R('WLD-017'), R('WLD-018')]);
    p.global.character = F.set([R('CHR-016')]);
    p.output.limits['suno.styles'] = 200;
    const o = generate(kb, p)('suno', 'service');
    const st = o.fields.find((f) => f.key === 'styles')!.text;
    expect(st.length).toBeLessThanOrEqual(200);
    expect(st).toContain('horn carrying the main melody');
    expect(o.omitted.some((x) => /P3/.test(x.why))).toBe(true);
  });
  it('TC-04 C1/C2はエラー、C4は警告', () => {
    const p = createProject();
    p.global.vocal.type = F.set('instrumental');
    p.global.vocal.lyrics = 'あ';
    ops.addTrack(p, R('INS-083'), 'lead');
    p.global.exclusions = [R('INS-083')];
    p.global.bpm = F.set(200);
    p.global.tempoFeel = F.set('slow');
    const c = checkConflicts(kb, p);
    expect(c.find((x) => x.rule === 'C1')!.level).toBe('error');
    expect(c.find((x) => x.rule === 'C2')!.level).toBe('error');
    expect(c.find((x) => x.rule === 'C4')!.level).toBe('warning');
  });
  it('TC-05 コード進行をStableへ：簡略化として記録', () => {
    const p = createProject();
    p.global.harmony = F.set('I–V–vi–IV');
    expect(generate(kb, p)('stable', 'service').omitted.some((o) => o.action === '簡略化')).toBe(true);
  });
  it('TC-06 ループ指定：全出力にループ表現と保証なし注記', () => {
    const p = createProject();
    p.global.loop.type = F.set('full');
    const g = generate(kb, p);
    for (const s of SERVICES) {
      const o = g(s.id, 'service');
      expect(o.notes.join()).toContain('保証されません');
      expect(o.fields.map((f) => f.text).join(' ')).toMatch(/loop|ループ/);
    }
  });
  it('TC-07 固有名詞の可能性：提案が出て、確認までそのまま出力しない', () => {
    const p = createProject();
    p.global.free = 'Some Band みたいな曲';
    expect(checkConflicts(kb, p).some((c) => c.rule === 'C8')).toBe(true);
    const text = () => generate(kb, p)('en_generic', 'service').fields[0].text;
    expect(text()).not.toContain('Some Band');
    p.acks['C8:free'] = true;
    expect(text()).toContain('Some Band');
  });
  it('TC-08 拍子3/4：Sunoは数値＋アクセント記述、Lyriaに制限注記（複雑拍子）', () => {
    const p = createProject();
    p.global.meter = F.set('3/4');
    expect(generate(kb, p)('suno', 'service').fields.find((f) => f.key === 'styles')!.text).toContain('3/4 waltz time, strong downbeat');
    p.global.meter = F.set('7/8');
    expect(generate(kb, p)('lyria', 'service').notes.join()).toContain('拍子');
  });
  it('Suno出力はタイトル・Styles・Lyrics・Exclude・設定案内に分離される', () => {
    const o = generate(kb, sampleA(kb))('suno', 'service');
    expect(o.fields.map((f) => f.key)).toEqual(['title', 'styles', 'lyrics', 'exclude', 'settings']);
  });
  it('全サービス×全形式で例外なく出力できる', () => {
    for (const p of [createProject(), sampleA(kb), sampleB(kb), sampleC(kb)]) {
      const g = generate(kb, p);
      for (const s of SERVICES) for (const f of FORMATS) expect(g(s.id, f.id).fields.length).toBeGreaterThan(0);
    }
  });
  it('区間ごとの構成記述と楽器の役割を含む（詳細版）', () => {
    const o = generate(kb, sampleA(kb))('en_generic', 'detailed');
    const t = o.fields[0].text;
    expect(t).toContain('Structure:');
    expect(t).toMatch(/violin carries the melody/);
    expect(t).toMatch(/solo Celtic harp/);
  });
  it('日本語出力・楽曲設計書', () => {
    const p = sampleC(kb);
    const ja = generate(kb, p)('ja_generic', 'service').fields[0].text;
    expect(ja).toContain('楽器：');
    expect(generate(kb, p)('suno', 'doc').fields[0].text).toContain('# 楽曲設計書');
  });
  it('重複除去：同じ要素は1回だけ', () => {
    const p = createProject();
    p.global.genres = F.set([R('GEN-024'), R('GEN-024')]);
    expect(buildDesign(kb, p).els.filter((e) => e.cat === 'genre').length).toBe(1);
  });
});

describe('おすすめ設計', () => {
  it('「切ない」で方向性の異なる3案（ピアノ・弦・民族）を提示', () => {
    const p = createProject();
    p.global.emotions = F.set([R('EMO-007')]);
    const r = recommend(kb, p);
    expect(r.proposals.length).toBe(3);
    expect(r.proposals.map((x) => x.key)).toEqual(expect.arrayContaining(['PRE-001', 'PRE-002', 'PRE-003']));
    expect(new Set(r.proposals.map((x) => x.family)).size).toBe(3);
  });
  it('採用時に利用者が指定した項目を上書きしない', () => {
    const p = createProject();
    p.global.emotions = F.set([R('EMO-007')]);
    p.global.bpm = F.set(100);
    const pr = recommend(kb, p).proposals[0];
    const ch = applyProposal(p, pr, { addInstruments: true });
    expect(p.global.bpm.v).toBe(100);
    expect(ch.find((c) => c.label === 'BPM')?.applied).toBe(false);
    expect(p.tracks.length).toBeGreaterThan(0);
  });
  it('条件がなければ案を出さず案内する', () => {
    expect(recommend(kb, createProject()).proposals.length).toBe(0);
  });
});

describe('ランダム生成', () => {
  it('固定した項目は変更しない', () => {
    const p = createProject();
    p.global.emotions = F.set([R('EMO-001')]);
    p.locks['global.emotions'] = true;
    ops.addTrack(p, R('INS-083'), 'lead');
    p.locks['tracks'] = true;
    randomize(kb, p, 'all', 'expert', seeded(42));
    expect(p.global.emotions.v![0].id).toBe('EMO-001');
    expect(p.tracks.length).toBe(1);
    expect(orphanCells(p)).toEqual([]);
  });
  it('条件を維持：指定済みは変えず、おまかせだけ埋める', () => {
    const p = createProject();
    p.global.genres = F.set([R('GEN-024')]);
    randomize(kb, p, 'keep', 'easy', seeded(7));
    expect(p.global.genres.v![0].id).toBe('GEN-024');
    expect(p.global.emotions.m).toBe('set');
  });
  it('おすすめの組み合わせから', () => {
    const p = createProject();
    expect(randomize(kb, p, 'preset', 'easy', seeded(3)).length).toBe(1);
  });
});

describe('保存形式', () => {
  it('JSON往復で設計全体が復元される', () => {
    const p = sampleB(kb);
    const r = migrateProject(JSON.parse(exportProject(p)));
    expect(r.ok).toBe(true);
    const back = r.project!;
    delete (back as any).exportedAt;
    expect(back.tracks).toEqual(p.tracks);
    expect(back.sections).toEqual(p.sections);
    expect(back.cells).toEqual(p.cells);
    expect(back.global).toEqual(p.global);
    expect(back.version).toBe(1);
  });
  it('不正な形式・新しい版を拒否し、参照先のないデータを整理する', () => {
    expect(migrateProject({ foo: 1 }).ok).toBe(false);
    const p = createProject();
    expect(migrateProject({ ...p, version: 99 }).ok).toBe(false);
    const q: any = structuredClone(p);
    q.cells['nope|x'] = { state: 'rest' };
    const r = migrateProject(q);
    expect(r.ok).toBe(true);
    expect(r.project!.cells['nope|x']).toBeUndefined();
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});

describe('サンプル・プリセット', () => {
  it('サンプルA/B/Cにエラーがない', () => {
    for (const make of [sampleA, sampleB, sampleC]) {
      const p = make(kb);
      expect(checkConflicts(kb, p).filter((c) => c.level === 'error')).toEqual([]);
      expect(orphanCells(p)).toEqual([]);
    }
  });
  it('サンプルA：導入ハープ独奏→ティンホイッスル→ヴァイオリンへ受け渡し', () => {
    const p = sampleA(kb);
    const [intro, a, b, end] = p.sections;
    expect(ops.playingTracks(p, intro.id).map((t) => t.instrument.id)).toEqual(['INS-006']);
    expect(ops.sectionLeads(p, a.id).map((t) => t.instrument.id)).toEqual(['INS-054']);
    expect(ops.sectionLeads(p, b.id).map((t) => t.instrument.id)).toEqual(['INS-001']);
    expect(ops.playingTracks(p, b.id).map((t) => t.instrument.id)).toEqual(expect.arrayContaining(['INS-003', 'INS-078']));
    expect(ops.playingTracks(p, end.id).length).toBe(1);
  });
  it('プリセット24件すべてからプロジェクトを作れる', () => {
    for (const pre of kb.presets) {
      const p = projectFromPreset(kb, pre.id);
      expect(p.name).toContain(pre.name_ja);
      expect(cellKey('a', 'b')).toBe('a|b');
    }
  });
});

describe('共通楽曲設計データのスキーマ', () => {
  it('サンプル・空プロジェクトが docs/PROJECT_SCHEMA.json に適合する', async () => {
    const Ajv = (await import('ajv/dist/2020.js')).default;
    const schema = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/PROJECT_SCHEMA.json'), 'utf8'));
    const v = new Ajv({ allErrors: true, strict: false }).compile(schema);
    for (const p of [createProject(), sampleA(kb), sampleB(kb), sampleC(kb), projectFromPreset(kb, 'PRE-011')]) {
      const ok = v(JSON.parse(JSON.stringify(p)));
      expect(ok, JSON.stringify(v.errors)).toBe(true);
    }
  });
});
