import { useState } from 'react';
import { getKB, SCENE_WLD, type KBItem } from '../data/kb';
import { update, setScreen, toast, useStore } from '../store/store';
import { ask } from '../store/store';
import type { Field, Ref, UiMode, KeySpec } from '../model/types';
import { atLeast } from '../model/modes';
import { F, defaultGlobal, sectionsFromTemplate } from '../model/defaults';
import { PURPOSES, TEMPO_FEELS, VOCAL_TYPES, VOICE_QUALITIES, VOICE_RANGES, VOCAL_ENSEMBLES, LYRIC_LANGS, TEMPLATES, METERS, MODES, TONICS, DURATION_PRESETS, LOOP_TYPES } from '../data/vocab';
import { applyTemplate, removeTrack } from '../model/ops';
import { fmt } from '../model/time';
import { Section, RefField, ChoiceField, NumberField, TextField, useProject, useMode, LockBtn, Help, Disclosure } from './common';
import { Recommend } from './Recommend';
import { RANDOM_FIELDS, randomize } from '../engine/random';
import { StatusBadge } from './Audio';

const isTheory = (cats: string[]) => (it: KBItem) => cats.includes(it.category || '');

export function BasicSettings() {
  const p = useProject();
  const mode = useMode();
  const g = p.global;
  const set = <K extends keyof typeof g>(k: K) => (v: (typeof g)[K]) => update((d) => ((d.global as any)[k] = v));
  const setV = <K extends keyof typeof g.vocal>(k: K) => (v: (typeof g.vocal)[K]) => update((d) => ((d.global.vocal as any)[k] = v));
  const purposes = g.purpose.m === 'set' ? g.purpose.v || [] : [];
  return (
    <div className="screen basic">
      <p className="intro-text">気になるところから選んでください。決めなくてよい項目は「おまかせ」のままで大丈夫です。</p>

      <Section title="楽曲の用途" id="purpose" help="何に使う曲かを選ぶと、プロンプトの情景描写や機能（ループ等）の参考になります。">
        <div className="field">
          <div className="field-head">
            <span className="field-label">用途（複数可）</span>
            <LockBtn path="global.purpose" />
          </div>
          <div className="choice-row">
            <button type="button" className={`chip mode ${g.purpose.m === 'auto' ? 'on' : ''}`} onClick={() => set('purpose')(F.auto())}>
              おまかせ
            </button>
            <button type="button" className={`chip mode ${g.purpose.m === 'unset' ? 'on' : ''}`} onClick={() => set('purpose')(F.unset())}>
              指定なし
            </button>
            {PURPOSES.map((o) => {
              const on = purposes.some((r) => r.text === o.ja);
              return (
                <button key={o.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => {
                  const v = on ? purposes.filter((r) => r.text !== o.ja) : [...purposes, { text: o.ja, en: o.en }];
                  set('purpose')(v.length ? F.set(v) : F.auto());
                }}>
                  {o.ja}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      <Section title="感情・印象と情景" id="feel" help="音楽と感情の対応は傾向であり、文化や文脈で変わります。複数選ぶと先頭が主・2番目以降が副になります。">
        <RefField label="感情・印象（複数可）" field={g.emotions} onChange={set('emotions')} types={['emotion']} lockPath="global.emotions" />
        <RefField label="情景（時間・季節・天候・自然）" field={g.scene} onChange={set('scene')} types={['world']} filter={(i) => SCENE_WLD.includes(i.id)} lockPath="global.scene" help="統合DBの「情景・世界観」のうち、時間帯・季節・天候・自然の項目です（表示上の分類）。" />
        <RefField label="世界観" field={g.world} onChange={set('world')} types={['world']} filter={(i) => !SCENE_WLD.includes(i.id)} lockPath="global.world" />
        <RefField label="使用場面（劇伴）" field={g.usage} onChange={set('usage')} types={['scene']} lockPath="global.usage" />
        <RefField label="キャラクターイメージ" field={g.character} onChange={set('character')} types={['character']} lockPath="global.character" help="性別や文化属性から楽器を直接決めない設計方針です（統合DB DR03-R-11）。行動・状態・関係性から選んでください。" />
      </Section>

      <Recommend />

      <Section title="ジャンル" id="genre">
        <RefField label="音楽ジャンル（複数可）" field={g.genres} onChange={set('genres')} types={['genre']} lockPath="global.genres" />
        {atLeast(mode, 'detail') && <RefField label="楽器編成（典型的な編成）" field={g.ensembleRefs} onChange={set('ensembleRefs')} types={['ensemble']} />}
      </Section>

      <Section title="好きな楽器" id="ins" right={<button type="button" className="btn small" onClick={() => setScreen('library')}>楽器ライブラリで選ぶ</button>}>
        {p.tracks.length ? (
          <div className="choice-row">
            {p.tracks.map((t) => (
              <span key={t.id} className="chip on removable">
                {t.instrument.text}
                <StatusBadge insId={t.instrument.id} />
                <button type="button" className="x" aria-label={`${t.instrument.text}を外す`} onClick={() => update((d) => removeTrack(d, t.id))}>
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="note">まだ楽器を選んでいません（おまかせ）。「楽器ライブラリで選ぶ」から96種類の楽器を選べます。</p>
        )}
        {atLeast(mode, 'detail') && (
          <p className="note">
            役割（主旋律・伴奏など）や区間ごとの出入りは
            <button type="button" className="link" onClick={() => setScreen('tracks')}>
              楽器構成エディター
            </button>
            で設定します。
          </p>
        )}
      </Section>

      <Section title="テンポ" id="tempo">
        <ChoiceField label="テンポの感覚" field={g.tempoFeel} onChange={set('tempoFeel')} options={TEMPO_FEELS.map((t) => ({ id: t.id, ja: t.ja, plain: `${t.plain}（目安 ${t.range[0]}〜${t.range[1]} BPM）` }))} lockPath="global.tempoFeel" />
        {atLeast(mode, 'detail') && <NumberField label="BPM（1分間の拍数）" field={g.bpm} onChange={set('bpm')} min={30} max={260} unit="BPM" lockPath="global.bpm" help="数値は方向付け程度で、生成AIの再現は未検証です。テンポ感の言葉と併記して出力します。" />}
      </Section>

      <Section title="歌声・歌詞" id="vocal">
        <ChoiceField label="歌声の種類" field={g.vocal.type} onChange={setV('type')} options={VOCAL_TYPES} lockPath="global.vocal.type" />
        {g.vocal.type.v !== 'instrumental' && (
          <>
            <ChoiceField label="声質" field={g.vocal.voice} onChange={setV('voice')} options={VOICE_QUALITIES} />
            <ChoiceField label="性別・声の種類" field={g.vocal.gender} onChange={setV('gender')} options={[{ id: 'female', ja: '女性' }, { id: 'male', ja: '男性' }, { id: 'mixed', ja: '男女' }]} />
            <ChoiceField label="ソロ・デュエット・合唱" field={g.vocal.ensemble} onChange={setV('ensemble')} options={VOCAL_ENSEMBLES} />
            {atLeast(mode, 'detail') && <ChoiceField label="声域" field={g.vocal.range} onChange={setV('range')} options={VOICE_RANGES} />}
            {atLeast(mode, 'expert') && <RefField label="歌唱技法" field={g.vocal.techniques} onChange={setV('techniques')} types={['technique']} filter={(i) => /声|合唱/.test(i.subcategory || '')} />}
            {g.vocal.type.v === 'lyrics' && (
              <>
                <ChoiceField label="歌詞の言語" field={g.vocal.language} onChange={setV('language')} options={LYRIC_LANGS.filter((x) => x.id !== 'other')} />
                <TextField label="歌詞（自由入力）" value={g.vocal.lyrics} onChange={(v) => update((d) => (d.global.vocal.lyrics = v), { coalesce: 'lyrics' })} multiline placeholder={'歌詞を入力（外部AIによる自動生成は行いません）\n[Verse] などの構成タグを含めてもかまいません'} help="区間ごとに歌詞を分けて入力することもできます（楽曲構成エディター）。歌詞は翻訳せず原文のまま出力します。" />
                <label className="check">
                  <input type="checkbox" checked={g.vocal.useStructureTags} onChange={(e) => update((d) => (d.global.vocal.useStructureTags = e.target.checked))} />
                  歌詞に構成タグ（[Verse] [Chorus] など）を付けて出力する
                </label>
              </>
            )}
          </>
        )}
      </Section>

      <Section title="楽曲構成テンプレート" id="template" right={atLeast(mode, 'detail') ? <button type="button" className="btn small" onClick={() => setScreen('structure')}>楽曲構成エディター</button> : undefined}>
        <div className="choice-row">
          {TEMPLATES.map((t) => (
            <button key={t.id} type="button" className={`chip ${g.structureTemplate === t.id ? 'on' : ''}`} aria-pressed={g.structureTemplate === t.id} title={t.plain} onClick={async () => {
              const edited = p.sections.length !== sectionsFromTemplate(g.structureTemplate).length || p.sections.some((s) => s.length.mode !== 'auto' || s.lyrics);
              if (edited && !(await ask('区間を作り直します。区間ごとの設定は失われます（楽器の演奏状態は同じ位置の区間へ可能な範囲で引き継ぎ、元に戻すで復元できます）。よろしいですか？'))) return;
              update((d) => applyTemplate(d, t.id));
            }}>
              {t.ja}
            </button>
          ))}
        </div>
        <p className="note">現在：{p.sections.map((s) => s.name).join(' → ')}</p>
      </Section>

      <Section title="楽曲時間・ループ" id="time" right={<button type="button" className="btn small" onClick={() => setScreen('time')}>詳しく設定</button>}>
        <div className="field">
          <div className="field-head">
            <span className="field-label">楽曲の長さ</span>
            <LockBtn path="global.duration" />
          </div>
          <div className="choice-row">
            <button type="button" className={`chip mode ${g.duration.m === 'auto' ? 'on' : ''}`} onClick={() => set('duration')(F.auto())}>
              おまかせ
            </button>
            {DURATION_PRESETS.map((s) => (
              <button key={s} type="button" className={`chip ${g.duration.m === 'set' && g.duration.v === s ? 'on' : ''}`} onClick={() => set('duration')(F.set(s))}>
                {fmt(s)}
              </button>
            ))}
            {g.duration.m === 'set' && !DURATION_PRESETS.includes(g.duration.v!) && <span className="chip on">{fmt(g.duration.v)}</span>}
          </div>
        </div>
        <ChoiceField label="ループ" field={g.loop.type} onChange={(f) => update((d) => (d.global.loop.type = f))} options={LOOP_TYPES} lockPath="global.loop.type" />
        <p className="note">目標時間やループはプロンプト上の設計意図であり、生成AIによる正確な再現は保証されません。</p>
      </Section>

      {atLeast(mode, 'expert') && <ExpertFields />}

      <Section title="除外したい要素" id="exclude" help="不要な楽器・声・ジャンルなどを指定します。対応するサービスでは除外欄に、非対応のサービスでは省略・代替して変換ログに記録します。">
        <ExclusionsField />
      </Section>

      <Section title="タイトル・自由設定" id="free">
        <TextField label="楽曲タイトル" value={g.title} onChange={(v) => update((d) => (d.global.title = v), { coalesce: 'title' })} placeholder="未入力ならプロジェクト名を使います" />
        <TextField label="自由設定（そのまま出力に含めます）" value={g.free} onChange={(v) => update((d) => (d.global.free = v), { coalesce: 'free' })} multiline placeholder="例：雨上がりの石畳を歩くような軽さ" help="実在のアーティスト名・既存曲名は、一般的な特徴（ジャンル・年代・編成など）に置き換えることを推奨します。" />
      </Section>

      <RandomPanel mode={mode} />

      <Disclosure summary="すべての設定を初期化">
        <p className="note">基本設定・楽器・構成をすべて初期状態に戻します。元に戻す（↶）で復元できます。</p>
        <button type="button" className="btn danger" onClick={async () => {
          if (!(await ask('この楽曲の設定をすべて初期化しますか？'))) return;
          update((d) => {
            d.global = defaultGlobal();
            for (const t of [...d.tracks]) removeTrack(d, t.id);
            d.sections = sectionsFromTemplate('single');
            d.cells = {};
            d.locks = {};
            d.acks = {};
          });
          toast('初期化しました（↶で元に戻せます）');
        }}>
          全体を初期化
        </button>
      </Disclosure>
    </div>
  );
}

function ExclusionsField() {
  const p = useProject();
  const ex = p.global.exclusions;
  const field: Field<Ref[]> = ex.length ? F.set(ex) : F.unset();
  return <RefField label="除外する要素" field={field} modes={[]} onChange={(f) => update((d) => (d.global.exclusions = f.m === 'set' ? f.v || [] : []))} types={['instrument', 'genre', 'technique']} placeholder="例：エレキギター、ドラム、合唱" />;
}

function ExpertFields() {
  const p = useProject();
  const g = p.global;
  const set = <K extends keyof typeof g>(k: K) => (v: (typeof g)[K]) => update((d) => ((d.global as any)[k] = v));
  const key = g.key.m === 'set' ? g.key.v! : null;
  const setKey = (patch: Partial<KeySpec>) => update((d) => (d.global.key = F.set({ mode: 'major', ...(d.global.key.m === 'set' ? d.global.key.v : {}), ...patch })));
  return (
    <Section title="専門設定（理論・表現・音響）" id="expert" help="音楽理論に基づく詳細指定です。生成AIでの再現は未検証です（旋法などは慣習的連想として扱います）。">
      <ChoiceField label="拍子" field={g.meter} onChange={set('meter')} options={METERS} lockPath="global.meter" />
      <div className="field">
        <div className="field-head">
          <span className="field-label">調性・旋法</span>
          <LockBtn path="global.key" />
          <Help>長調=明るい・短調=暗いは初期値の傾向で、文化・他の要素で変わります（統合DB DR03-R-05）。</Help>
          {g.key.off && <span className="badge warn">無効化中</span>}
        </div>
        <div className="choice-row">
          {(['auto', 'unset'] as const).map((m) => (
            <button key={m} type="button" className={`chip mode ${g.key.m === m ? 'on' : ''}`} onClick={() => set('key')({ m })}>
              {m === 'auto' ? 'おまかせ' : '指定なし'}
            </button>
          ))}
        </div>
        <div className="row2">
          <label>
            主音
            <select value={key?.tonic || ''} onChange={(e) => setKey({ tonic: e.target.value || undefined })}>
              <option value="">指定しない</option>
              {TONICS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            音階・旋法
            <select value={key?.mode || ''} onChange={(e) => (e.target.value ? setKey({ mode: e.target.value }) : set('key')(F.auto()))}>
              <option value="">選択</option>
              {MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.ja}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <RefField label="音階・旋法（理論項目・非西洋理論）" field={g.scales} onChange={set('scales')} types={['theory', 'non_western_theory']} filter={(i) => i.item_type === 'non_western_theory' || isTheory(['A'])(i)} />
      <div className="field">
        <div className="field-head">
          <span className="field-label">コード進行</span>
          <Help>ローマ数字で記述（例：I–V–vi–IV、短調は i–VII–VI–VII）。生成AIでの再現は保証されません。</Help>
        </div>
        <div className="choice-row">
          <button type="button" className={`chip mode ${g.harmony.m === 'auto' ? 'on' : ''}`} onClick={() => set('harmony')(F.auto())}>
            おまかせ
          </button>
          {['I–V–vi–IV', 'vi–IV–I–V', 'ii–V–I', 'i–VII–VI–VII', 'i–VII–VI–V', 'I–vi–IV–V'].map((c) => (
            <button key={c} type="button" className={`chip ${g.harmony.m === 'set' && g.harmony.v === c ? 'on' : ''}`} onClick={() => set('harmony')(F.set(c))}>
              {c}
            </button>
          ))}
        </div>
        <input aria-label="コード進行（自由入力）" value={g.harmony.m === 'set' ? g.harmony.v || '' : ''} placeholder="自由入力（例：I–IV–iv–I）" onChange={(e) => set('harmony')(e.target.value ? F.set(e.target.value) : F.auto())} />
      </div>
      <RefField label="和声（理論項目）" field={g.harmonyRefs} onChange={set('harmonyRefs')} types={['theory']} filter={isTheory(['A'])} />
      <ChoiceField label="転調" field={g.modulation} onChange={set('modulation')} modes={['auto', 'unset', 'none']} options={[{ id: 'final_up', ja: '最後の区間で上へ転調' }]} help="区間ごとの調の変更は楽曲構成エディターで指定できます。" />
      <RefField label="旋律の特徴" field={g.melody} onChange={set('melody')} types={['theory']} filter={isTheory(['C'])} />
      <RefField label="リズムパターン" field={g.rhythm} onChange={set('rhythm')} types={['theory', 'non_western_theory']} filter={(i) => isTheory(['B'])(i) || ['NWT-010', 'NWT-016', 'NWT-017', 'NWT-022', 'NWT-023', 'NWT-025', 'NWT-026', 'NWT-030'].includes(i.id)} />
      <RefField label="アーティキュレーション" field={g.articulation} onChange={set('articulation')} types={['theory', 'technique']} filter={(i) => ['F-03', 'F-04', 'F-05', 'F-09', 'TEC-001', 'TEC-002', 'TEC-005'].includes(i.id)} />
      <RefField label="ダイナミクス" field={g.dynamics} onChange={set('dynamics')} types={['theory']} filter={(i) => ['F-01', 'F-02', 'F-06'].includes(i.id)} />
      <RefField label="演奏技法（全体）" field={g.techniques} onChange={set('techniques')} types={['technique']} help="楽器ごと・区間ごとの技法は楽器構成エディターで指定できます。" />
      <RefField label="音響・ミキシング表現" field={g.production} onChange={set('production')} types={['theory']} filter={isTheory(['G'])} help="ミキシング語は制作感の方向付けで、具体的なミックス値の制御ではありません（DR-04 SUNO-K-12、未実証）。" />
      <RefField label="構成・編曲の理論項目" field={g.form} onChange={set('form')} types={['theory']} filter={isTheory(['D', 'E'])} />
    </Section>
  );
}

function RandomPanel({ mode }: { mode: UiMode }) {
  const kb = getKB();
  const locks = useStore((s) => s.project.locks);
  const [field, setField] = useState(RANDOM_FIELDS[0].path);
  const run = (scope: Parameters<typeof randomize>[2], label: string) =>
    update((d) => {
      const ch = randomize(kb, d, scope, mode);
      toast(ch.length ? `${label}：${ch.join('・')}を変更（↶で戻せます）` : '変更できる項目がありません（固定中または対象外）');
    });
  const fields = RANDOM_FIELDS.filter((f) => atLeast(mode, f.level));
  return (
    <Section title="ランダム生成" id="random" help="🔒で固定した項目は変更しません。ランダムは現在のモードで表示される項目のみが対象です。">
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => run('all', '全体ランダム')}>全体ランダム</button>
        <button type="button" className="btn" onClick={() => run('keep', '条件を維持')}>選択条件を維持してランダム</button>
        <button type="button" className="btn" onClick={() => run('instruments', '楽器編成')} disabled={!!locks['tracks']}>楽器編成ランダム</button>
        <button type="button" className="btn" onClick={() => run('structure', '楽曲構成')} disabled={!!locks['structure']}>楽曲構成ランダム</button>
        <button type="button" className="btn" onClick={() => run('preset', 'おすすめ')}>おすすめの組み合わせから</button>
      </div>
      <div className="row2">
        <label>
          項目別
          <select value={field} onChange={(e) => setField(e.target.value)}>
            {fields.map((f) => (
              <option key={f.path} value={f.path}>
                {f.label}
                {locks[f.path] ? '（固定中）' : ''}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" onClick={() => run({ field }, '項目別ランダム')}>この項目だけランダム</button>
      </div>
      <div className="choice-row">
        <span className="note">固定：</span>
        <LockLabel path="tracks" label="楽器編成" />
        <LockLabel path="structure" label="楽曲構成" />
      </div>
    </Section>
  );
}
function LockLabel({ path, label }: { path: string; label: string }) {
  return (
    <span className="lock-label">
      <LockBtn path={path} />
      {label}
    </span>
  );
}
