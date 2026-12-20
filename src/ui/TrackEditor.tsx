import { useState } from 'react';
import { getKB, refFromItem, jaName, searchItems, type KBItem } from '../data/kb';
import { update, setScreen, setMode, toast } from '../store/store';
import { ask } from '../store/store';
import type { Role, Track, Cell, InstrumentSettings, Ref, Project } from '../model/types';
import { atLeast } from '../model/modes';
import * as ops from '../model/ops';
import { ROLES, DYNAMICS, DENSITIES, RANGES, roleOpt } from '../data/vocab';
import { Sheet, useProject, useMode, Help, RefPicker, ItemRow } from './common';
import { StatusBadge, AuditionButton } from './Audio';
import { isSet } from '../model/defaults';

export const TRACK_COLORS = ['#d9a441', '#5fa8d3', '#c97b9b', '#7bbf8a', '#b48ad9', '#e07a5f', '#4fb3a9', '#c9b458', '#8aa1d9', '#d98a5f'];
const color = (i: number) => TRACK_COLORS[i % TRACK_COLORS.length];

type View = 'grid' | 'roles' | 'section';

export function TrackEditor() {
  const p = useProject();
  const mode = useMode();
  const [view, setView] = useState<View>('grid');
  const [tapMode, setTapMode] = useState<'toggle' | 'detail'>('toggle');
  const [cellSel, setCellSel] = useState<{ t: string; s: string } | null>(null);
  const [trackSel, setTrackSel] = useState<string | null>(null);
  const [secSel, setSecSel] = useState<string | null>(null);
  const [adding, setAdding] = useState<Role | 'any' | null>(null);
  if (!atLeast(mode, 'detail'))
    return (
      <div className="screen">
        <div className="card">
          <p>楽器構成エディターは「こだわり」モード以上で使えます。かんたんモードで選んだ楽器や区間の設定はそのまま保持されています。</p>
          <button type="button" className="btn primary" onClick={() => setMode('detail')}>
            こだわりモードにする
          </button>
        </div>
      </div>
    );
  return (
    <div className="screen tracks">
      <div className="toolbar" role="toolbar" aria-label="楽器構成エディターの操作">
        <div className="seg" role="radiogroup" aria-label="表示">
          {(
            [
              ['grid', '表（DAW風）'],
              ['section', '区間ごと'],
              ['roles', '役割別の編成'],
            ] as [View, string][]
          ).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
              {l}
            </button>
          ))}
        </div>
        <button type="button" className="btn" onClick={() => setAdding('any')}>
          ＋ 楽器トラック
        </button>
        <Help label="楽器構成エディターの使い方">
          縦が楽器トラック、横が楽曲の区間です。マスをタップすると演奏／休止が切り替わります。マスの詳細設定は「タップの動作」を「詳細設定」にするか、区間ごと表示の「詳細」から開きます。楽曲構成エディターと同じデータを編集しているので、どちらで変えても即座に反映されます。
        </Help>
      </div>
      {!p.tracks.length && (
        <div className="card empty-state">
          <p>楽器トラックがありません。</p>
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={() => setAdding('any')}>
              楽器を追加
            </button>
            <button type="button" className="btn" onClick={() => setScreen('library')}>
              楽器ライブラリへ
            </button>
          </div>
        </div>
      )}
      {p.tracks.length > 0 && view === 'grid' && (
        <>
          <div className="seg small" role="radiogroup" aria-label="マスをタップしたときの動作">
            <span className="seg-label">タップの動作：</span>
            <button type="button" role="radio" aria-checked={tapMode === 'toggle'} className={tapMode === 'toggle' ? 'on' : ''} onClick={() => setTapMode('toggle')}>
              演奏／休止を切替
            </button>
            <button type="button" role="radio" aria-checked={tapMode === 'detail'} className={tapMode === 'detail' ? 'on' : ''} onClick={() => setTapMode('detail')}>
              詳細設定を開く
            </button>
          </div>
          <Grid p={p} onCell={(t, s) => (tapMode === 'toggle' ? update((d) => ops.toggleCell(d, t, s)) : setCellSel({ t, s }))} onTrack={setTrackSel} onSection={setSecSel} />
          <Legend />
        </>
      )}
      {p.tracks.length > 0 && view === 'section' && <SectionView p={p} onDetail={(t, s) => setCellSel({ t, s })} onTrack={setTrackSel} onSection={setSecSel} />}
      {view === 'roles' && <RoleView p={p} onAdd={setAdding} onTrack={setTrackSel} />}
      {cellSel && <CellSheet tId={cellSel.t} sId={cellSel.s} onClose={() => setCellSel(null)} />}
      {trackSel && <TrackSheet tId={trackSel} onClose={() => setTrackSel(null)} />}
      {secSel && <SectionMenu sId={secSel} onClose={() => setSecSel(null)} />}
      {adding && <AddTrackSheet role={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

function cellLabel(p: Project, t: Track, sId: string) {
  const c = ops.getCell(p, t.id, sId);
  const r = ops.effectiveRole(p, t, sId);
  return { c, r, play: c.state === 'play', overridden: !!c.role, detail: !!c.settings };
}

function Grid({ p, onCell, onTrack, onSection }: { p: Project; onCell: (t: string, s: string) => void; onTrack: (t: string) => void; onSection: (s: string) => void }) {
  return (
    <div className="grid-wrap" role="region" aria-label="楽器構成表（横にスクロールできます）" tabIndex={0}>
      <table className="grid">
        <thead>
          <tr>
            <th scope="col" className="sticky corner">
              楽器・役割
            </th>
            {p.sections.map((s) => {
              const ens = isSet(s.s.ensemble) ? s.s.ensemble.v : null;
              return (
                <th key={s.id} scope="col">
                  <button type="button" className="sec-head" onClick={() => onSection(s.id)} aria-label={`区間「${s.name}」の一括操作`}>
                    <span>{s.name}</span>
                    {ens && <small>{ens === 'solo' ? '独奏' : ens === 'tutti' ? '合奏' : '小編成'}</small>}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {p.tracks.map((t, i) => (
            <tr key={t.id}>
              <th scope="row" className="sticky track-head" style={{ borderLeftColor: color(i) }}>
                <button type="button" className="track-btn" onClick={() => onTrack(t.id)} aria-label={`${t.instrument.text}（${roleOpt(t.role).ja}）のトラック操作`}>
                  <span className="t-name">{t.instrument.text}</span>
                  <span className="t-role">{roleOpt(t.role).ja}</span>
                </button>
              </th>
              {p.sections.map((s) => {
                const { r, play, overridden, detail } = cellLabel(p, t, s.id);
                return (
                  <td key={s.id}>
                    <button
                      type="button"
                      className={`cell ${play ? 'play' : 'rest'} ${r === 'lead' && play ? 'lead' : ''}`}
                      style={play ? { background: `color-mix(in srgb, ${color(i)} 32%, transparent)`, borderColor: color(i) } : undefined}
                      aria-pressed={play}
                      aria-label={`${t.instrument.text}・${s.name}：${play ? '演奏' : '休止'}${play ? `、${roleOpt(r).ja}` : ''}${detail ? '、詳細設定あり' : ''}`}
                      onClick={() => onCell(t.id, s.id)}
                    >
                      <span className="cell-icon" aria-hidden>
                        {play ? (r === 'lead' ? '★' : '♪') : '—'}
                      </span>
                      <span className="cell-text">{play ? (overridden ? roleOpt(r).ja : '演奏') : '休止'}</span>
                      {detail && (
                        <span className="cell-dot" aria-hidden>
                          ⚙
                        </span>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Legend() {
  return (
    <p className="legend note">
      <span className="lg play">♪ 演奏</span>
      <span className="lg lead">★ 主旋律</span>
      <span className="lg rest">— 休止</span>
      <span className="lg">⚙ 詳細設定あり</span>
      ／区間名・楽器名をタップすると一括操作
    </p>
  );
}

function SectionView({ p, onDetail, onTrack, onSection }: { p: Project; onDetail: (t: string, s: string) => void; onTrack: (t: string) => void; onSection: (s: string) => void }) {
  const [sid, setSid] = useState(p.sections[0]?.id);
  const s = p.sections.find((x) => x.id === sid) || p.sections[0];
  return (
    <div className="card">
      <div className="choice-row scroll" role="tablist" aria-label="区間">
        {p.sections.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === s.id} className={`chip ${x.id === s.id ? 'on' : ''}`} onClick={() => setSid(x.id)}>
            {x.name}
          </button>
        ))}
      </div>
      <div className="btn-row">
        <button type="button" className="btn small" onClick={() => onSection(s.id)}>
          この区間を一括操作（独奏・合奏・主旋律）
        </button>
      </div>
      <ul className="sec-tracks">
        {p.tracks.map((t, i) => {
          const { r, play, detail } = cellLabel(p, t, s.id);
          return (
            <li key={t.id} style={{ borderLeftColor: color(i) }}>
              <button type="button" className="link" onClick={() => onTrack(t.id)}>
                {t.instrument.text}
              </button>
              <button type="button" className={`cell inline ${play ? 'play' : 'rest'}`} aria-pressed={play} onClick={() => update((d) => ops.toggleCell(d, t.id, s.id))} aria-label={`${t.instrument.text}：${play ? '演奏中（タップで休止）' : '休止中（タップで演奏）'}`}>
                {play ? '♪ 演奏' : '— 休止'}
              </button>
              <label className="sr-only" htmlFor={`role-${t.id}`}>
                {t.instrument.text}の役割
              </label>
              <select id={`role-${t.id}`} value={ops.getCell(p, t.id, s.id).role || ''} onChange={(e) => update((d) => ops.setCell(d, t.id, s.id, { role: (e.target.value || undefined) as Role }))}>
                <option value="">{roleOpt(t.role).ja}（トラックの役割）</option>
                {ROLES.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.ja}
                  </option>
                ))}
              </select>
              <button type="button" className="btn small" onClick={() => onDetail(t.id, s.id)}>
                詳細{detail ? '⚙' : ''}
              </button>
              {r === 'lead' && play && <span className="badge gold">★主旋律</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RoleView({ p, onAdd, onTrack }: { p: Project; onAdd: (r: Role) => void; onTrack: (t: string) => void }) {
  return (
    <div className="roles">
      {ROLES.map((r) => {
        const ts = p.tracks.filter((t) => t.role === r.id);
        return (
          <section key={r.id} className="card role-card">
            <div className="card-head">
              <h2>{r.ja}</h2>
              <span className="note">{r.plain}</span>
              <button type="button" className="btn small" onClick={() => onAdd(r.id)}>
                ＋ 追加
              </button>
            </div>
            {ts.length ? (
              <ul className="plain-list">
                {ts.map((t) => (
                  <li key={t.id}>
                    <button type="button" className="link" onClick={() => onTrack(t.id)}>
                      {t.instrument.text}
                    </button>
                    <StatusBadge insId={t.instrument.id} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="note">なし</p>
            )}
          </section>
        );
      })}
      <p className="note">同じ楽器を別の役割に置くこともできます（例：ピアノを主旋律と低音に）。区間ごとの役割の変更は「表」または「区間ごと」で行います。</p>
    </div>
  );
}

function recommendedFor(role: Role | 'any'): KBItem[] {
  const kb = getKB();
  if (role === 'any') return [];
  const re = { lead: /主旋律|旋律|全役割/, counter: /対旋律|内声/, harmony: /伴奏|和声/, bass: /低音/, rhythm: /リズム/, pad: /背景|装飾|複層/ }[role];
  return kb.byType.instrument.filter((i) => (i.roles || []).some((x) => re.test(x)));
}

function AddTrackSheet({ role, onClose }: { role: Role | 'any'; onClose: () => void }) {
  const kb = getKB();
  const [q, setQ] = useState('');
  const [r, setR] = useState<Role>(role === 'any' ? 'harmony' : role);
  const [onlyRec, setOnlyRec] = useState(role !== 'any');
  const rec = new Set(recommendedFor(r).map((i) => i.id));
  let list = searchItems(kb, q, { types: ['instrument'] });
  if (onlyRec) list = list.filter((i) => rec.has(i.id));
  const [free, setFree] = useState('');
  return (
    <Sheet title="楽器トラックを追加" onClose={onClose}>
      <label className="row2">
        役割
        <select value={r} onChange={(e) => setR(e.target.value as Role)}>
          {ROLES.map((x) => (
            <option key={x.id} value={x.id}>
              {x.ja}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={onlyRec} onChange={(e) => setOnlyRec(e.target.checked)} />
        この役割が得意な楽器（統合DBの「役割」）のみ表示 — 他の楽器も選べます
      </label>
      <label className="search">
        <span className="sr-only">検索</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="楽器名・感覚語で検索" />
      </label>
      <ul className="item-list">
        {list.map((it) => (
          <ItemRow
            key={it.id}
            it={it}
            checked={false}
            extra={rec.has(it.id) ? <span className="badge gold">おすすめ</span> : undefined}
            onToggle={() => {
              update((d) => ops.addTrack(d, refFromItem(it), r));
              toast(`${jaName(it)}（${roleOpt(r).ja}）を追加しました`);
              onClose();
            }}
          />
        ))}
      </ul>
      <form
        className="free-input"
        onSubmit={(e) => {
          e.preventDefault();
          if (!free.trim()) return;
          update((d) => ops.addTrack(d, { text: free.trim() }, r));
          onClose();
        }}
      >
        <label>
          <span>一覧にない楽器（自由入力）</span>
          <input value={free} onChange={(e) => setFree(e.target.value)} />
        </label>
        <button type="submit" className="btn">
          追加
        </button>
      </form>
    </Sheet>
  );
}

function TrackSheet({ tId, onClose }: { tId: string; onClose: () => void }) {
  const p = useProject();
  const mode = useMode();
  const kb = getKB();
  const t = p.tracks.find((x) => x.id === tId);
  const [changing, setChanging] = useState(false);
  if (!t) return null;
  const idx = p.tracks.indexOf(t);
  const it = t.instrument.id ? kb.byId.get(t.instrument.id) : undefined;
  return (
    <Sheet title={`トラック：${t.instrument.text}`} onClose={onClose}>
      {it && <AuditionButton insId={it.id} name={jaName(it)} />}
      <div className="field">
        <span className="field-label">役割（全区間の基本）</span>
        <div className="choice-row">
          {ROLES.map((r) => (
            <button key={r.id} type="button" className={`chip ${t.role === r.id ? 'on' : ''}`} aria-pressed={t.role === r.id} onClick={() => update((d) => (d.tracks.find((x) => x.id === tId)!.role = r.id))}>
              {r.ja}
            </button>
          ))}
        </div>
      </div>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => setChanging(true)}>
          楽器を変更
        </button>
        <button type="button" className="btn" onClick={() => (update((d) => ops.duplicateTrack(d, tId)), toast('トラックを複製しました'))}>
          複製
        </button>
        <button type="button" className="btn" disabled={idx === 0} onClick={() => update((d) => ops.moveTrack(d, tId, -1))}>
          ↑ 上へ
        </button>
        <button type="button" className="btn" disabled={idx === p.tracks.length - 1} onClick={() => update((d) => ops.moveTrack(d, tId, 1))}>
          ↓ 下へ
        </button>
        <button type="button" className="btn" onClick={() => update((d) => ops.setTrackAll(d, tId, 'play'))}>
          全区間で演奏
        </button>
        <button type="button" className="btn" onClick={() => update((d) => ops.setTrackAll(d, tId, 'rest'))}>
          全区間で休止
        </button>
        <button
          type="button"
          className="btn danger"
          onClick={async () => {
            if (!(await ask(`「${t.instrument.text}」のトラックを削除しますか？（元に戻すで復元できます）`))) return;
            update((d) => ops.removeTrack(d, tId));
            onClose();
          }}
        >
          削除
        </button>
      </div>
      {atLeast(mode, 'expert') ? (
        <SettingsEditor
          title="このトラック全体の演奏設定（専門）"
          insId={t.instrument.id}
          value={t.settings}
          expert
          onChange={(v) => update((d) => (d.tracks.find((x) => x.id === tId)!.settings = v), { coalesce: `ts:${tId}` })}
        />
      ) : (
        <p className="note">演奏技法・音域・強弱・密度などの楽器別設定は専門モードで指定できます。</p>
      )}
      {changing && (
        <RefPicker
          title="新しい楽器"
          types={['instrument']}
          selected={[]}
          allowFree
          max={1}
          onClose={() => setChanging(false)}
          onChange={(v) => {
            if (!v[0]) return;
            update((d) => (d.tracks.find((x) => x.id === tId)!.instrument = v[v.length - 1]));
            setChanging(false);
            toast('楽器を変更しました（区間の設定は保持）');
          }}
        />
      )}
    </Sheet>
  );
}

export function SettingsEditor({ title, value, onChange, expert, insId }: { title: string; value: InstrumentSettings; onChange: (v: InstrumentSettings) => void; expert: boolean; insId?: string }) {
  const [picking, setPicking] = useState(false);
  const kb = getKB();
  const ins = insId ? kb.byId.get(insId) : undefined;
  const set = (patch: Partial<InstrumentSettings>) => onChange({ ...value, ...patch });
  const sel = (label: string, key: 'dynamics' | 'range' | 'density', opts: { id: string; ja: string }[]) => (
    <label className="row2">
      {label}
      <select value={value[key] || ''} onChange={(e) => set({ [key]: e.target.value || undefined })}>
        <option value="">指定なし</option>
        {opts.map((o) => (
          <option key={o.id} value={o.id}>
            {o.ja}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="settings-editor">
      <h3 className="sub">{title}</h3>
      {sel('強弱', 'dynamics', DYNAMICS)}
      {expert && sel('音域', 'range', RANGES)}
      {expert && sel('演奏の密度', 'density', DENSITIES)}
      {expert && (
        <div className="field">
          <span className="field-label">演奏技法</span>
          <div className="choice-row">
            {(value.technique || []).map((r, i) => (
              <span key={i} className="chip on removable">
                {r.text}
                <button type="button" className="x" aria-label={`${r.text}を外す`} onClick={() => set({ technique: value.technique!.filter((_, j) => j !== i) })}>
                  ×
                </button>
              </span>
            ))}
            <button type="button" className="chip add" onClick={() => setPicking(true)}>
              ＋ 技法
            </button>
          </div>
          {ins?.techniques?.length ? <p className="note">この楽器の代表的な技法（統合DB）：{ins.techniques.join('、')}</p> : null}
        </div>
      )}
      {expert && (
        <label className="row2">
          リズム
          <input value={value.rhythm || ''} onChange={(e) => set({ rhythm: e.target.value || undefined })} placeholder="例：8分音符の刻み、付点リズム" />
        </label>
      )}
      <label className="row2">
        自由設定
        <input value={value.free || ''} onChange={(e) => set({ free: e.target.value || undefined })} placeholder="例：遠くで鳴っている感じ" />
      </label>
      {picking && <RefPicker title="演奏技法" types={['technique', 'theory']} filter={(i) => i.item_type === 'technique' || ['F-03', 'F-04', 'F-07'].includes(i.id)} selected={value.technique || []} onClose={() => setPicking(false)} onChange={(v: Ref[]) => set({ technique: v })} />}
    </div>
  );
}

function CellSheet({ tId, sId, onClose }: { tId: string; sId: string; onClose: () => void }) {
  const p = useProject();
  const mode = useMode();
  const t = p.tracks.find((x) => x.id === tId);
  const s = p.sections.find((x) => x.id === sId);
  if (!t || !s) return null;
  const c: Cell = ops.getCell(p, tId, sId);
  return (
    <Sheet title={`${t.instrument.text} × ${s.name}`} onClose={onClose}>
      <div className="field">
        <span className="field-label">演奏・休止</span>
        <div className="choice-row">
          <button type="button" className={`chip ${c.state === 'play' ? 'on' : ''}`} aria-pressed={c.state === 'play'} onClick={() => update((d) => ops.setCell(d, tId, sId, { state: 'play' }))}>
            ♪ 演奏
          </button>
          <button type="button" className={`chip ${c.state === 'rest' ? 'on' : ''}`} aria-pressed={c.state === 'rest'} onClick={() => update((d) => ops.setCell(d, tId, sId, { state: 'rest' }))}>
            — 休止
          </button>
        </div>
      </div>
      <div className="field">
        <span className="field-label">この区間での役割</span>
        <div className="choice-row">
          <button type="button" className={`chip ${!c.role ? 'on' : ''}`} onClick={() => update((d) => ops.setCell(d, tId, sId, { role: undefined }))}>
            トラックの役割（{roleOpt(t.role).ja}）
          </button>
          {ROLES.map((r) => (
            <button key={r.id} type="button" className={`chip ${c.role === r.id ? 'on' : ''}`} onClick={() => update((d) => ops.setCell(d, tId, sId, { role: r.id }))}>
              {r.ja}
            </button>
          ))}
        </div>
        <button type="button" className="btn small" onClick={() => (update((d) => ops.handoffLead(d, sId, tId, 'rest')), toast('主旋律をこの楽器へ受け渡しました（元の主旋律は休止）'))}>
          この区間の主旋律をこの楽器へ受け渡す
        </button>
      </div>
      <SettingsEditor title="この区間での演奏設定" insId={t.instrument.id} value={c.settings || {}} expert={atLeast(mode, 'expert')} onChange={(v) => update((d) => ops.setCell(d, tId, sId, { settings: v }), { coalesce: `cs:${tId}:${sId}` })} />
    </Sheet>
  );
}

export function SectionMenu({ sId, onClose }: { sId: string; onClose: () => void }) {
  const p = useProject();
  const s = p.sections.find((x) => x.id === sId);
  const [pickSolo, setPickSolo] = useState(false);
  const [pickLead, setPickLead] = useState(false);
  if (!s) return null;
  const leads = ops.sectionLeads(p, sId);
  return (
    <Sheet title={`区間「${s.name}」の一括操作`} onClose={onClose}>
      <p className="note">現在の主旋律：{leads.length ? leads.map((t) => t.instrument.text).join('・') : 'なし'}</p>
      <div className="btn-row">
        <button type="button" className="btn" onClick={() => update((d) => ops.setSectionAll(d, sId, 'play'))}>
          全楽器を演奏
        </button>
        <button type="button" className="btn" onClick={() => update((d) => ops.setSectionAll(d, sId, 'rest'))}>
          全楽器を休止
        </button>
        <button type="button" className="btn" onClick={() => setPickSolo(true)} disabled={!p.tracks.length}>
          独奏にする…
        </button>
        <button type="button" className="btn" onClick={() => (update((d) => ops.setTutti(d, sId)), toast('合奏（全員演奏）にしました。「復元」で元に戻せます'))} disabled={!p.tracks.length}>
          合奏にする
        </button>
        <button type="button" className="btn" disabled={!ops.canRestore(s)} onClick={() => (update((d) => ops.restoreBackup(d, sId)), toast('独奏・合奏の前の状態に戻しました'))}>
          独奏・合奏の前に戻す
        </button>
        <button type="button" className="btn" onClick={() => setPickLead(true)} disabled={!p.tracks.length}>
          主旋律を受け渡す…
        </button>
        <button type="button" className="btn ghost" onClick={() => (onClose(), setScreen('structure'))}>
          区間の詳細設定（楽曲構成）へ
        </button>
      </div>
      {(pickSolo || pickLead) && (
        <div className="field">
          <span className="field-label">{pickSolo ? '独奏する楽器（他は休止。変更前の状態は保存されます）' : '主旋律を担当する楽器（今の主旋律担当は休止）'}</span>
          <div className="choice-row">
            {p.tracks.map((t) => (
              <button
                key={t.id}
                type="button"
                className="chip"
                onClick={() => {
                  update((d) => (pickSolo ? ops.setSolo(d, sId, t.id) : ops.handoffLead(d, sId, t.id, 'rest')));
                  toast(pickSolo ? `${t.instrument.text}の独奏にしました` : `主旋律を${t.instrument.text}へ受け渡しました`);
                  setPickSolo(false);
                  setPickLead(false);
                }}
              >
                {t.instrument.text}
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
