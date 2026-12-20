import { useState } from 'react';
import { update, setScreen, setMode, toast } from '../store/store';
import { ask } from '../store/store';
import type { Project, Section, Field, Ref, KeySpec } from '../model/types';
import { atLeast, SECTION_FIELDS } from '../model/modes';
import * as ops from '../model/ops';
import { F, isSet } from '../model/defaults';
import { TEMPLATES, TRANSITIONS, TEMPO_FEELS, ENERGY_LABELS, ENSEMBLE_SIZES, DYNAMICS, METERS, MODES, TONICS, STRUCTURE_TAGS, roleOpt } from '../data/vocab';
import { computeTime, fmt } from '../model/time';
import { useProject, useMode, Help, Disclosure, RefPicker } from './common';
import { sectionTag } from '../engine/prompt';
import { TRACK_COLORS } from './TrackEditor';

export function StructureEditor() {
  const p = useProject();
  const mode = useMode();
  if (!atLeast(mode, 'detail'))
    return (
      <div className="screen">
        <div className="card">
          <p>楽曲構成エディターは「こだわり」モード以上で使えます。かんたんモードでは「基本設定」の楽曲構成テンプレートを選べます。</p>
          <button type="button" className="btn primary" onClick={() => setMode('detail')}>
            こだわりモードにする
          </button>
        </div>
      </div>
    );
  return (
    <div className="screen structure">
      <div className="card">
        <div className="card-head">
          <h2>構成テンプレート</h2>
          <Help>テンプレートを選ぶと区間を作り直します。区間はあとから追加・削除・並べ替えできます。</Help>
        </div>
        <div className="choice-row">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`chip ${p.global.structureTemplate === t.id ? 'on' : ''}`}
              title={t.plain}
              onClick={async () => {
                if (!(await ask(`「${t.ja}」で区間を作り直しますか？区間ごとの設定は失われます（元に戻すで復元できます）。`))) return;
                update((d) => ops.applyTemplate(d, t.id));
              }}
            >
              {t.ja}
            </button>
          ))}
        </div>
      </div>
      <ArcView p={p} />
      <ol className="sections">
        {p.sections.map((s, i) => (
          <li key={s.id}>
            <SectionCard p={p} s={s} i={i} />
            {i < p.sections.length - 1 && <TransitionRow p={p} s={s} next={p.sections[i + 1]} />}
          </li>
        ))}
      </ol>
      <div className="btn-row">
        <button type="button" className="btn primary" onClick={() => update((d) => ops.addSection(d))}>
          ＋ 区間を追加
        </button>
      </div>
    </div>
  );
}

export function ArcView({ p, compact }: { p: Project; compact?: boolean }) {
  const tp = computeTime(p);
  const n = p.sections.length;
  const known = tp.sections.every((s) => s.sec && s.sec > 0);
  const widths = p.sections.map((_, i) => (known ? tp.sections[i].sec! : 1));
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const W = 640;
  const H = 110;
  const top = 18;
  const bottom = H - 4;
  let x = 0;
  const loop = isSet(p.global.loop.type) ? p.global.loop.type.v : null;
  let li = -1;
  let le = -1;
  if (loop === 'full' || loop === 'ambient') (li = 0), (le = n - 1);
  if (loop === 'after_intro') (li = Math.min(1, n - 1)), (le = n - 1);
  if (loop === 'range') {
    li = p.sections.findIndex((s) => s.id === p.global.loop.start);
    le = p.sections.findIndex((s) => s.id === p.global.loop.end);
  }
  const blocks = p.sections.map((s, i) => {
    const w = (widths[i] / total) * W;
    const b = { s, x, w, e: isSet(s.s.energy) ? s.s.energy.v : 3, playing: ops.playingTracks(p, s.id).length };
    x += w;
    return b;
  });
  const pts = blocks.map((b) => [b.x + b.w / 2, bottom - ((b.e - 1) / 4) * (bottom - top)]);
  const loopX0 = li >= 0 && le >= li ? blocks[li].x : null;
  const loopX1 = li >= 0 && le >= li ? blocks[le].x + blocks[le].w : null;
  const summary = blocks.map((b) => `${b.s.name}：盛り上がり${b.e}（${ENERGY_LABELS[b.e]}）、楽器${b.playing}つ`).join('／');
  return (
    <figure className="card arc">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`楽曲の区間と盛り上がりの推移。${summary}`} preserveAspectRatio="none">
        {loopX0 !== null && (
          <g>
            <rect x={loopX0} y={2} width={loopX1! - loopX0} height={bottom + 2} className="arc-loop" />
          </g>
        )}
        {blocks.map((b, i) => (
          <g key={b.s.id}>
            <rect x={b.x + 1} y={bottom - ((b.e - 1) / 4) * (bottom - top) - 4} width={Math.max(1, b.w - 2)} height={bottom - (bottom - ((b.e - 1) / 4) * (bottom - top) - 4)} className="arc-block" style={{ fill: `color-mix(in srgb, ${TRACK_COLORS[i % TRACK_COLORS.length]} 30%, transparent)` }} />
          </g>
        ))}
        <polyline points={pts.map((q) => q.join(',')).join(' ')} className="arc-line" />
        {pts.map((q, i) => (
          <circle key={i} cx={q[0]} cy={q[1]} r={4} className="arc-dot" />
        ))}
      </svg>
      <div className="arc-labels" aria-hidden="true">
        {blocks.map((b, i) => (
          <span key={b.s.id} style={{ flex: `${b.w} 1 0` }}>
            {b.s.name}
            <small>{known ? fmt(widths[i]) : `${b.playing}楽器`}・{ENERGY_LABELS[b.e]}</small>
          </span>
        ))}
      </div>
      {loopX0 !== null && (
        <p className="note arc-loop-text">
          ⟲ ループ範囲：{p.sections[li].name} 〜 {p.sections[le].name}（青い点線の枠）
        </p>
      )}
      <figcaption className="note">
        区間の並びと盛り上がり（1〜5）の設計イメージです。実際の波形や生成された音源の分析結果ではありません。{known ? '横幅は概算の時間に比例。' : '横幅は均等（時間が未確定の区間があるため）。'}
      </figcaption>
    </figure>
  );
}

function TransitionRow({ s, next }: { p: Project; s: Section; next: Section }) {
  const v = s.transition.m === 'set' ? s.transition.v : 'auto';
  const opt = TRANSITIONS.find((t) => t.id === v);
  return (
    <div className="transition">
      <span aria-hidden>↓</span>
      <label>
        <span className="sr-only">
          「{s.name}」から「{next.name}」への接続
        </span>
        <select value={v} onChange={(e) => update((d) => (d.sections.find((x) => x.id === s.id)!.transition = e.target.value === 'auto' ? F.auto() : F.set(e.target.value)))}>
          {TRANSITIONS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.ja}
            </option>
          ))}
        </select>
      </label>
      {opt?.plain && <small>{opt.plain}</small>}
      {s.transition.off && <span className="badge warn">無効化中</span>}
    </div>
  );
}

function SectionCard({ p, s, i }: { p: Project; s: Section; i: number }) {
  const mode = useMode();
  const tp = computeTime(p);
  const playing = ops.playingTracks(p, s.id);
  const leads = ops.sectionLeads(p, s.id);
  const ens = isSet(s.s.ensemble) ? s.s.ensemble.v : null;
  const energy = isSet(s.s.energy) ? s.s.energy.v : 3;
  const vocalLyrics = p.global.vocal.type.v === 'lyrics';
  const tag = sectionTag(s, i, p.sections.length, p.global.structureTemplate);
  return (
    <article className="card section-card" aria-label={`区間${i + 1}：${s.name}`}>
      <div className="sec-top">
        <span className="sec-num">{i + 1}</span>
        <label className="sec-name">
          <span className="sr-only">区間名</span>
          <input value={s.name} onChange={(e) => update((d) => ops.renameSection(d, s.id, e.target.value), { coalesce: `rn:${s.id}` })} />
        </label>
        <span className="badge">{tp.sections[i]?.sec ? `約${fmt(tp.sections[i].sec)}` : '長さおまかせ'}</span>
      </div>
      <div className="btn-row compact">
        <button type="button" className="btn small" disabled={i === 0} onClick={() => update((d) => ops.moveSection(d, s.id, -1))} aria-label="前へ移動">
          ↑
        </button>
        <button type="button" className="btn small" disabled={i === p.sections.length - 1} onClick={() => update((d) => ops.moveSection(d, s.id, 1))} aria-label="後ろへ移動">
          ↓
        </button>
        <button type="button" className="btn small" onClick={() => update((d) => ops.duplicateSection(d, s.id))}>
          複製
        </button>
        <button type="button" className="btn small" disabled={i === 0} onClick={() => (update((d) => ops.copyFromPrevious(d, s.id)), toast('前の区間の設定と演奏状態をコピーしました'))}>
          前の区間をコピー
        </button>
        <button type="button" className="btn small" onClick={() => update((d) => ops.addSection(d, undefined, i + 1))}>
          後ろに追加
        </button>
        <button
          type="button"
          className="btn small danger"
          disabled={p.sections.length <= 1}
          onClick={async () => {
            if (!(await ask(`区間「${s.name}」を削除しますか？（元に戻すで復元できます）`))) return;
            update((d) => ops.removeSection(d, s.id));
          }}
        >
          削除
        </button>
      </div>

      <div className="sec-summary">
        <div>
          <strong>演奏中：</strong>
          {p.tracks.length ? (playing.length ? playing.map((t) => `${t.instrument.text}${ops.effectiveRole(p, t, s.id) === 'lead' ? '★' : ''}`).join('、') : '全休止') : '楽器未選択'}
          <button type="button" className="link" onClick={() => setScreen('tracks')}>
            楽器構成で編集
          </button>
        </div>
      </div>

      {p.tracks.length > 0 && (
        <div className="row2">
          <label>
            主旋律の楽器
            <select
              value={leads.length === 1 ? leads[0].id : leads.length ? '__multi' : ''}
              onChange={(e) => {
                const v = e.target.value;
                if (!v || v === '__multi') return;
                update((d) => ops.handoffLead(d, s.id, v, 'rest'));
                toast('主旋律を受け渡しました（元の担当は休止）');
              }}
            >
              <option value="">{leads.length ? '' : 'なし'}</option>
              {leads.length > 1 && <option value="__multi">{leads.map((t) => t.instrument.text).join('・')}</option>}
              {p.tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.instrument.text}（{roleOpt(t.role).ja}）
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span className="field-label">編成</span>
            <div className="choice-row">
              <button type="button" className={`chip ${!ens ? 'on' : ''}`} onClick={() => update((d) => (d.sections.find((x) => x.id === s.id)!.s.ensemble = F.auto()))}>
                おまかせ
              </button>
              {ENSEMBLE_SIZES.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={`chip ${ens === o.id ? 'on' : ''}`}
                  onClick={() =>
                    update((d) => {
                      if (o.id === 'tutti') ops.setTutti(d, s.id);
                      else if (o.id === 'solo') {
                        const target = leads[0] || playing[0] || d.tracks[0];
                        if (target) ops.setSolo(d, s.id, target.id);
                      } else d.sections.find((x) => x.id === s.id)!.s.ensemble = F.set('small');
                    })
                  }
                >
                  {o.ja}
                </button>
              ))}
              {s.soloBackup && (
                <button type="button" className="chip" onClick={() => update((d) => ops.restoreBackup(d, s.id))}>
                  元に戻す
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="field">
        <span className="field-label" id={`en-${s.id}`}>
          盛り上がり：{energy}（{ENERGY_LABELS[energy]}）
        </span>
        <input type="range" min={1} max={5} step={1} value={energy} aria-labelledby={`en-${s.id}`} aria-valuetext={ENERGY_LABELS[energy]} onChange={(e) => update((d) => (d.sections.find((x) => x.id === s.id)!.s.energy = F.set(+e.target.value)), { coalesce: `en:${s.id}` })} />
      </div>

      <Disclosure summary={`区間ごとの設定（継承・上書き）${overrideCount(s) ? `：上書き${overrideCount(s)}件` : ''}`}>
        <p className="note">「継承」は全体設定の値をそのまま使います。必要な項目だけ上書きできます。</p>
        {SECTION_FIELDS.filter((f) => atLeast(mode, f.level) && f.key !== 'ensemble').map((f) => (
          <OverrideRow key={f.key} p={p} s={s} k={f.key as keyof Section['s']} label={f.label} />
        ))}
        <div className="row2">
          <label>
            構成タグ（プロンプト用）
            <select value={s.tag || ''} onChange={(e) => update((d) => (d.sections.find((x) => x.id === s.id)!.tag = e.target.value || undefined))}>
              <option value="">自動（{tag}）</option>
              {STRUCTURE_TAGS.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        {atLeast(mode, 'expert') && <LengthRow s={s} />}
      </Disclosure>
      {vocalLyrics && (
        <label className="field">
          <span className="field-label">この区間の歌詞</span>
          <textarea rows={3} value={s.lyrics || ''} onChange={(e) => update((d) => (d.sections.find((x) => x.id === s.id)!.lyrics = e.target.value), { coalesce: `ly:${s.id}` })} placeholder="区間ごとに歌詞を分けると、構成タグの下に配置して出力します" />
        </label>
      )}
    </article>
  );
}

const overrideCount = (s: Section) => Object.entries(s.s).filter(([k, f]) => k !== 'energy' && k !== 'ensemble' && (f as Field<unknown>).m !== 'inherit').length;

function inheritedText(p: Project, k: string): string {
  const g: any = p.global;
  const map: Record<string, any> = { bpm: g.bpm, tempoFeel: g.tempoFeel, emotions: g.emotions, meter: g.meter, key: g.key, chords: g.harmony, techniques: g.techniques, production: g.production, dynamics: g.dynamics, vocal: g.vocal.type, free: { m: 'unset' } };
  const f = map[k];
  if (!f || f.m !== 'set') return f?.m === 'unset' ? '指定なし' : 'おまかせ';
  const v = f.v;
  if (Array.isArray(v)) return v.map((r: Ref) => r.text).join('・');
  if (k === 'tempoFeel') return TEMPO_FEELS.find((t) => t.id === v)?.ja || v;
  if (k === 'key') return `${v.tonic || ''} ${MODES.find((m) => m.id === v.mode)?.ja || v.mode}`;
  if (k === 'vocal') return v === 'instrumental' ? '歌声なし' : '歌声あり';
  return String(v);
}

function OverrideRow({ p, s, k, label }: { p: Project; s: Section; k: keyof Section['s']; label: string }) {
  const f = s.s[k] as Field<any>;
  const overridden = f.m !== 'inherit';
  const set = (nf: Field<any>) => update((d) => ((d.sections.find((x) => x.id === s.id)!.s as any)[k] = nf), { coalesce: `ov:${s.id}:${k}` });
  const [picking, setPicking] = useState(false);
  return (
    <div className={`override ${overridden ? 'on' : ''}`}>
      <div className="override-head">
        <span className="field-label">{label}</span>
        {overridden ? (
          <button type="button" className="btn small ghost" onClick={() => ops.clearOverride && update((d) => ops.clearOverride(d, s.id, k))}>
            上書き解除
          </button>
        ) : (
          <>
            <span className="inherit-val">継承：{inheritedText(p, k as string)}</span>
            <button type="button" className="btn small" onClick={() => set(k === 'emotions' || k === 'techniques' || k === 'production' ? { m: 'set', v: [] } : { m: 'set' })}>
              上書き
            </button>
          </>
        )}
        {f.off && <span className="badge warn">無効化中</span>}
      </div>
      {overridden && (
        <div className="override-body">
          {k === 'bpm' && <input type="number" inputMode="numeric" min={30} max={260} value={f.v ?? ''} placeholder="BPM" onChange={(e) => set(e.target.value ? F.set(+e.target.value) : { m: 'set' })} aria-label="BPM" />}
          {k === 'tempoFeel' && <Select value={f.v} opts={TEMPO_FEELS} onChange={(v) => set(F.set(v))} label="テンポ感" />}
          {k === 'dynamics' && <Select value={f.v} opts={DYNAMICS} onChange={(v) => set(F.set(v))} label="強弱" />}
          {k === 'meter' && <Select value={f.v} opts={METERS} onChange={(v) => set(F.set(v))} label="拍子" />}
          {k === 'vocal' && <Select value={f.v} opts={[{ id: 'on', ja: '歌声あり' }, { id: 'off', ja: '歌声なし' }, { id: 'choir', ja: '合唱を加える' }]} onChange={(v) => set(F.set(v))} label="歌声・合唱" />}
          {k === 'key' && (
            <div className="row2">
              <Select value={(f.v as KeySpec | undefined)?.tonic} opts={TONICS.map((t) => ({ id: t, ja: t }))} onChange={(v) => set(F.set({ mode: (f.v as KeySpec)?.mode || 'major', tonic: v }))} label="主音" />
              <Select value={(f.v as KeySpec | undefined)?.mode} opts={MODES} onChange={(v) => set(F.set({ ...(f.v || {}), mode: v }))} label="音階・旋法" />
            </div>
          )}
          {(k === 'chords' || k === 'free') && <input value={f.v || ''} onChange={(e) => set(e.target.value ? F.set(e.target.value) : { m: 'set' })} placeholder={k === 'chords' ? '例：vi–IV–I–V' : '例：鳥のさえずりのような装飾'} aria-label={label} />}
          {(k === 'emotions' || k === 'techniques' || k === 'production') && (
            <div className="choice-row">
              {(f.v || []).map((r: Ref, j: number) => (
                <span key={j} className="chip on removable">
                  {r.text}
                  <button type="button" className="x" aria-label={`${r.text}を外す`} onClick={() => set(F.set((f.v || []).filter((_: Ref, x: number) => x !== j)))}>
                    ×
                  </button>
                </span>
              ))}
              <button type="button" className="chip add" onClick={() => setPicking(true)}>
                ＋ 選ぶ
              </button>
              {picking && (
                <RefPicker
                  title={label}
                  types={k === 'emotions' ? ['emotion'] : k === 'techniques' ? ['technique'] : ['theory']}
                  filter={k === 'production' ? (i) => i.category === 'G' : undefined}
                  selected={f.v || []}
                  allowFree
                  onClose={() => setPicking(false)}
                  onChange={(v) => set(F.set(v))}
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Select({ value, opts, onChange, label }: { value?: string; opts: { id: string; ja: string }[]; onChange: (v: string) => void; label: string }) {
  return (
    <label className="inline-select">
      <span className="sr-only">{label}</span>
      <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>
          選択してください
        </option>
        {opts.map((o) => (
          <option key={o.id} value={o.id}>
            {o.ja}
          </option>
        ))}
      </select>
    </label>
  );
}

function LengthRow({ s }: { s: Section }) {
  const L = s.length;
  const set = (patch: Partial<Section['length']>) => update((d) => (d.sections.find((x) => x.id === s.id)!.length = { ...L, ...patch }), { coalesce: `len:${s.id}` });
  return (
    <div className="field">
      <span className="field-label">区間の長さ</span>
      <div className="choice-row">
        {(
          [
            ['auto', 'おまかせ'],
            ['sec', '秒数'],
            ['bars', '小節数'],
            ['ratio', '全体の割合(%)'],
          ] as const
        ).map(([m, l]) => (
          <button key={m} type="button" className={`chip ${L.mode === m ? 'on' : ''}`} onClick={() => set({ mode: m, value: m === 'auto' ? undefined : L.value })}>
            {l}
          </button>
        ))}
        {L.mode !== 'auto' && (
          <input type="number" inputMode="decimal" min={0} max={L.mode === 'ratio' ? 100 : 999} value={L.value ?? ''} aria-label="長さの値" onChange={(e) => set({ value: e.target.value ? +e.target.value : undefined })} />
        )}
      </div>
    </div>
  );
}
