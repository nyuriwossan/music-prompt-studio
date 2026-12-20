import { describe, it, expect, beforeAll } from 'vitest';
import { loadTestKB } from './helpers';
import { refFromItem, type KB } from '../../src/data/kb';
import { createProject, F, uid } from '../../src/model/defaults';
import * as ops from '../../src/model/ops';
import { sampleA, sampleB, sampleC } from '../../src/model/samples';
import { buildConsult, acquisition, sectionEffective, fixedItems, SCOPES } from '../../src/engine/consult';
import { migrateProject, exportProject } from '../../src/model/migrate';
import { generate } from '../../src/engine/prompt';
import { checkConflicts } from '../../src/engine/conflicts';

let kb: KB;
beforeAll(() => {
  kb = loadTestKB();
});
const R = (id: string) => refFromItem(kb.byId.get(id)!);

describe('AIアレンジ相談：設計の自動取得', () => {
  it('楽曲名・用途・感情・世界観・ジャンル・楽器と役割・構成・BPM・拍子・調性・時間・除外を取り込む', () => {
    const p = sampleA(kb);
    const t = buildConsult(kb, p).text;
    for (const s of ['Moonlit Glen', 'ゲームのBGM', '郷愁・追憶', '夜・星空', 'ケルト音楽', 'ティンホイッスル：基本の役割＝主旋律', '80 BPM', '6/8', 'D ドリア旋法', '2分30秒', 'エレキギター', '余韻を残す']) expect(t).toContain(s);
    for (const i of [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 14]) expect(t).toMatch(new RegExp(`## ${i}\\. `) );
  });
  it('おまかせ・指定なし・なしを区別する', () => {
    const p = createProject();
    p.global.genres = F.unset();
    p.global.modulation = F.none();
    const t = buildConsult(kb, p).text;
    expect(t).toMatch(/おまかせ（未決定。あなたが提案してよい）：.*感情・印象/);
    expect(t).toMatch(/指定なし（.*）：.*ジャンル/);
    expect(t).toMatch(/なし（使わないと決めている）：.*転調/);
    expect(acquisition(p).find((a) => a.label === 'ジャンル')!.state).toBe('unset');
  });
});

describe('区間別の楽器編成・役割と継承・上書き', () => {
  it('区間ごとの演奏・休止・役割変更・主旋律の交代・加わる/抜ける楽器を出力する', () => {
    const p = sampleA(kb);
    const t = buildConsult(kb, p).text;
    expect(t).toMatch(/### 1\. 導入[\s\S]*?- 演奏：ケルトハープ（主旋律・この区間で役割変更/);
    expect(t).toMatch(/### 3\. 後半[\s\S]*?- 演奏：.*ヴァイオリン（主旋律）/);
    expect(t).toMatch(/### 3\. 後半[\s\S]*?- 休止：ティンホイッスル/);
    expect(t).toMatch(/### 3\. 後半[\s\S]*?- 前の区間から加わる：ヴァイオリン、チェロ、ボーラン/);
    expect(t).toMatch(/### 3\. 後半[\s\S]*?主旋律の担当が交代：ヴァイオリン/);
    expect(t).toMatch(/### 2\. 前半[\s\S]*?次の区間への接続：徐々にテンポを上げる/);
  });
  it('継承と上書きの実効値を区別して出す', () => {
    const p = sampleA(kb);
    const [intro, , b] = p.sections;
    const ei = sectionEffective(p, intro);
    const eb = sectionEffective(p, b);
    expect(ei.find((e) => e.label === 'BPM')).toEqual({ label: 'BPM', value: '80 BPM', src: '全体から継承' });
    expect(eb.find((e) => e.label === 'BPM')).toEqual({ label: 'BPM', value: '96 BPM', src: '区間で指定' });
    const t = buildConsult(kb, p).text;
    expect(t).toContain('BPM：96 BPM（区間で指定）');
    expect(t).toContain('BPM：80 BPM（全体から継承）');
    // 上書き解除で継承に戻る
    ops.clearOverride(p, b.id, 'bpm');
    expect(sectionEffective(p, p.sections[2]).find((e) => e.label === 'BPM')!.src).toBe('全体から継承');
  });
  it('区間・トラックの追加・削除後も整合した出力になる', () => {
    const p = sampleB(kb);
    ops.removeTrack(p, p.tracks[0].id);
    ops.removeSection(p, p.sections[1].id);
    ops.addSection(p, '追加区間');
    const t = buildConsult(kb, p).text;
    expect(t).not.toContain('ホルン');
    expect(t).toContain('追加区間');
  });
});

describe('変更許可範囲・固定項目', () => {
  it('3種の範囲がそれぞれ反映され、固定項目はどの範囲でも出力される', () => {
    const p = sampleC(kb);
    p.consult.fixed = ['instruments', 'lyrics'];
    p.locks['global.bpm'] = true;
    for (const s of SCOPES) {
      p.consult.scope = s.id;
      const t = buildConsult(kb, p).text;
      expect(t).toContain(`**${s.ja}**：${s.instruction}`);
      expect(t).toMatch(/固定（変更禁止）です。.*楽器編成.*テンポ・BPM.*歌詞/);
      expect(t).toContain('無断で変更せず、理由と代替案を示してください');
    }
    expect(fixedItems(p)).toContain('テンポ・BPM');
  });
  it('既定は「調整を許可」', () => {
    expect(createProject().consult.scope).toBe('adjust');
  });
});

describe('参考楽曲', () => {
  it('複数登録でき、曲ごとの要素が出力され、確認できない場合の注意が付く', () => {
    const p = createProject();
    p.consult.references = [
      { id: uid('r'), title: '曲A', artist: '作者A', url: 'https://example.com/a', range: '1:20〜1:50', elements: ['melody', 'timbre'], note: '跳ねる感じ' },
      { id: uid('r'), title: '曲B', artist: '', url: '', range: '', elements: ['structure'], note: '' },
    ];
    const t = buildConsult(kb, p).text;
    expect(t).toContain('### 参考1：曲A ／ 作者A');
    expect(t).toContain('参考にしたい要素：旋律の特徴、音色');
    expect(t).toContain('### 参考2：曲B');
    expect(t).toContain('参考にしたい要素：楽曲構成');
    expect(t).toContain('確認したと主張しないでください');
    expect(t).toContain('旋律・歌詞・特徴的なフレーズを複製しないでください');
  });
  it('参考楽曲なしでも利用でき、その章は省略される', () => {
    const t = buildConsult(kb, createProject()).text;
    expect(t).not.toContain('参考楽曲情報');
    expect(t).toContain('## 11. 変更許可範囲');
  });
});

describe('出力要件・対象サービス・添付', () => {
  it('日英の出力要件とサービス仕様が反映される', () => {
    const p = sampleA(kb);
    p.consult.promptLang = 'ja';
    expect(buildConsult(kb, p).text).toMatch(/最適化済みプロンプト（日本語）/);
    p.consult.promptLang = 'both';
    expect(buildConsult(kb, p).text).toMatch(/最適化済みプロンプト（英語と日本語の両方）/);
    p.consult.promptLang = 'en';
    p.consult.service = 'suno';
    const t = buildConsult(kb, p).text;
    expect(t).toMatch(/Suno.*向けの最適化済みプロンプト（英語）/);
    expect(t).toContain('Styles');
    expect(t).toContain('日本語で回答してください');
    expect(t).toContain('初心者向けの説明');
    expect(t).toContain('音楽的な提案（あなたの判断）と、確認済みの事実');
    p.consult.service = 'stable';
    expect(buildConsult(kb, p).text).toContain('Stable Audio');
  });
  it('直接出力プロンプトとJSONを必要に応じて添付する', () => {
    const p = sampleA(kb);
    p.consult.attachDirect = true;
    p.consult.attachJson = false;
    let r = buildConsult(kb, p);
    expect(r.text).toContain('付録A');
    expect(r.text).not.toContain('付録B');
    p.consult.attachDirect = false;
    p.consult.attachJson = true;
    r = buildConsult(kb, p);
    expect(r.text).not.toContain('付録A');
    expect(r.text).toContain('"format": "music-prompt-studio/project"');
  });
  it('歌詞は原文のまま、追加要望も原文で入る', () => {
    const p = createProject();
    p.global.vocal.type = F.set('lyrics');
    p.global.vocal.lyrics = '星の降る夜に';
    p.consult.request = 'ハープは絶対に残してほしい。';
    p.consult.purposes = ['feedback'];
    const t = buildConsult(kb, p).text;
    expect(t).toContain('星の降る夜に');
    expect(t).toContain('ハープは絶対に残してほしい。');
    expect(t).toContain('次に試す修正');
  });
});

describe('保存・復元と回帰', () => {
  it('相談設定がJSON往復で保存・復元される', () => {
    const p = sampleB(kb);
    p.consult.scope = 'bold';
    p.consult.purposes = ['loop', 'alt'];
    p.consult.references.push({ id: 'r1', title: 'X', artist: 'Y', url: '', range: '', elements: ['tempo'], note: 'n' });
    p.consult.request = '後半をもっと壮大に';
    const back = migrateProject(JSON.parse(exportProject(p))).project!;
    expect(back.consult).toEqual(p.consult);
  });
  it('相談設定のない旧データを読み込むと既定値で補う', () => {
    const p: any = createProject();
    delete p.consult;
    const r = migrateProject(p);
    expect(r.ok).toBe(true);
    expect(r.project!.consult.scope).toBe('adjust');
    expect(r.project!.consult.references).toEqual([]);
  });
  it('既存の直接出力・矛盾チェックは相談設定の影響を受けない', () => {
    const p = sampleA(kb);
    const before = JSON.stringify(generate(kb, p)('suno', 'service').fields);
    const c1 = checkConflicts(kb, p).length;
    p.consult.scope = 'bold';
    p.consult.request = 'テスト';
    expect(JSON.stringify(generate(kb, p)('suno', 'service').fields)).toBe(before);
    expect(checkConflicts(kb, p).length).toBe(c1);
  });
});
