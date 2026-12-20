import { update } from '../store/store';
import { F, isSet } from '../model/defaults';
import { DURATION_PRESETS, LOOP_TYPES, INTRO_TYPES, ENDING_TYPES } from '../data/vocab';
import { computeTime, fmt } from '../model/time';
import { checkConflicts, LEVEL_LABEL } from '../engine/conflicts';
import { getKB } from '../data/kb';
import { Section, ChoiceField, useProject, useMode, LockBtn } from './common';
import { ArcView } from './StructureEditor';
import { atLeast } from '../model/modes';

export function TimeLoop() {
  const p = useProject();
  const mode = useMode();
  const g = p.global;
  const tp = computeTime(p);
  const dur = isSet(g.duration) ? g.duration.v : null;
  const min = dur ? Math.floor(dur / 60) : '';
  const sec = dur ? dur % 60 : '';
  const setDur = (m: number, s: number) => {
    const v = Math.max(1, Math.round(m * 60 + s));
    update((d) => (d.global.duration = F.set(v)), { coalesce: 'dur' });
  };
  const issues = checkConflicts(getKB(), p).filter((c) => c.target === 'time');
  const loopType = isSet(g.loop.type) ? g.loop.type.v : null;
  return (
    <div className="screen time">
      <Section title="楽曲の長さ" id="dur">
        <div className="field">
          <div className="field-head">
            <span className="field-label">長さ</span>
            <LockBtn path="global.duration" />
          </div>
          <div className="choice-row">
            <button type="button" className={`chip mode ${g.duration.m === 'auto' ? 'on' : ''}`} onClick={() => update((d) => (d.global.duration = F.auto()))}>
              おまかせ
            </button>
            {DURATION_PRESETS.map((s) => (
              <button key={s} type="button" className={`chip ${dur === s ? 'on' : ''}`} onClick={() => update((d) => (d.global.duration = F.set(s)))}>
                {fmt(s)}
              </button>
            ))}
          </div>
          <div className="row2 time-input">
            <label>
              自由指定：分
              <input type="number" inputMode="numeric" min={0} max={30} value={min} onChange={(e) => setDur(+e.target.value || 0, +sec || 0)} />
            </label>
            <label>
              秒
              <input type="number" inputMode="numeric" min={0} max={59} value={sec} onChange={(e) => setDur(+min || 0, Math.min(59, +e.target.value || 0))} />
            </label>
          </div>
        </div>
        <table className="time-table">
          <caption>区間ごとの時間（設計上の概算）</caption>
          <thead>
            <tr>
              <th scope="col">区間</th>
              <th scope="col">時間</th>
              <th scope="col">算出根拠</th>
            </tr>
          </thead>
          <tbody>
            {tp.sections.map((s) => (
              <tr key={s.id}>
                <th scope="row">{s.name}</th>
                <td>{s.sec != null ? `${s.estimated ? '約' : ''}${fmt(s.sec)}` : '—'}</td>
                <td>{s.basis}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">合計</th>
              <td>{tp.sum != null ? `約${fmt(tp.sum)}` : '算出不可'}</td>
              <td>目標：{dur ? fmt(dur) : 'おまかせ'}</td>
            </tr>
          </tfoot>
        </table>
        {atLeast(mode, 'expert') ? <p className="note">区間ごとの秒数・小節数・割合は楽曲構成エディターの各区間「区間ごとの設定」で指定できます。</p> : <p className="note">区間ごとの秒数・小節数・割合の指定は専門モードで使えます。</p>}
      </Section>

      <Section title="ループ" id="loop">
        <ChoiceField label="ループ方式" field={g.loop.type} onChange={(f) => update((d) => (d.global.loop.type = f))} options={LOOP_TYPES} lockPath="global.loop.type" />
        {loopType === 'range' && (
          <div className="row2">
            <label>
              開始区間
              <select value={g.loop.start || ''} onChange={(e) => update((d) => (d.global.loop.start = e.target.value))}>
                <option value="">選択</option>
                {p.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              終了区間
              <select value={g.loop.end || ''} onChange={(e) => update((d) => (d.global.loop.end = e.target.value))}>
                <option value="">選択</option>
                {p.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <ArcView p={p} compact />
      </Section>

      <Section title="イントロと終わり方" id="ends">
        <ChoiceField label="イントロ" field={g.intro} onChange={(f) => update((d) => (d.global.intro = f))} options={INTRO_TYPES} />
        {g.intro.m === 'set' && g.intro.v === 'custom' && (
          <label className="row2">
            イントロの長さ（秒）
            <input type="number" inputMode="numeric" min={1} max={120} value={g.introSec ?? ''} onChange={(e) => update((d) => (d.global.introSec = e.target.value ? +e.target.value : undefined))} />
          </label>
        )}
        <ChoiceField label="終わり方" field={g.ending} onChange={(f) => update((d) => (d.global.ending = f))} options={ENDING_TYPES} />
      </Section>

      {issues.length > 0 && (
        <Section title="時間・ループの確認" id="issues">
          <ul className="conflicts">
            {issues.map((c) => (
              <li key={c.key} className={c.level}>
                <span className={`badge ${c.level}`}>{LEVEL_LABEL[c.level]}</span> {c.msg}
                {c.hint && <small>{c.hint}</small>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="note">BPM・拍子・小節数から算出する時間は、テンポ変化などを考慮した設計上の概算です。目標時間やループはプロンプト上の設計意図であり、生成AIによる正確な再現を保証しません。</p>
    </div>
  );
}
