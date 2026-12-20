import { useMemo, useState } from 'react';
import { Consult } from './Consult';
import { getKB } from '../data/kb';
import { update, setScreen, toast, type Screen } from '../store/store';
import { generate, SERVICES, FORMATS } from '../engine/prompt';
import { checkConflicts, LEVEL_LABEL } from '../engine/conflicts';
import { useProject, Disclosure, copyText, download, safeName, Help } from './common';

const SVC_DATA_NAME: Record<string, string> = { suno: 'Suno（最優先）', udio: 'Udio', stable: 'Stable Audio', lyria: 'Google Lyria系', eleven: 'Eleven Music', musicgen: 'MusicGen', other: 'その他' };

export function Output() {
  const [tab, setTab] = useState<'direct' | 'consult'>('direct');
  return (
    <div className="screen output">
      <div className="seg" role="tablist" aria-label="出力方法">
        <button type="button" role="tab" aria-selected={tab === 'direct'} className={tab === 'direct' ? 'on' : ''} onClick={() => setTab('direct')}>
          直接出力
        </button>
        <button type="button" role="tab" aria-selected={tab === 'consult'} className={tab === 'consult' ? 'on' : ''} onClick={() => setTab('consult')}>
          AIアレンジ相談
        </button>
      </div>
      <p className="note">{tab === 'direct' ? '工房のルールで音楽生成AI向けプロンプトに変換し、そのまま使う方式です。' : 'ChatGPT・Claude・Gemini などに設計と相談内容を渡し、対話で設計やプロンプトを改善する方式です。'}</p>
      {tab === 'direct' ? <DirectOutput /> : <Consult />}
    </div>
  );
}

function DirectOutput() {
  const kb = getKB();
  const p = useProject();
  const service = p.output.service;
  const format = p.output.format;
  const gen = useMemo(() => generate(kb, p), [kb, p]);
  const out = useMemo(() => gen(service, format), [gen, service, format]);
  const conflicts = useMemo(() => checkConflicts(kb, p), [kb, p]);
  const svc = SERVICES.find((s) => s.id === service)!;
  const setOut = (patch: Partial<typeof p.output>) => update((d) => Object.assign(d.output, patch));
  const all = out.fields.map((f) => `【${f.label}】\n${f.text}`).join('\n\n');
  const specData = kb.services?.service_specifications?.services?.find((s: any) => s.service === SVC_DATA_NAME[service]);
  const active = conflicts.filter((c) => !p.acks[c.key]);
  return (
    <div>
      <div className="card">
        <div className="row2">
          <label>
            出力先
            <select value={service} onChange={(e) => setOut({ service: e.target.value })}>
              <optgroup label="優先対応">
                {SERVICES.filter((s) => s.group === 'priority').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="その他の対応候補">
                {SERVICES.filter((s) => s.group === 'other').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label>
            出力形式
            <select value={format} onChange={(e) => setOut({ format: e.target.value })}>
              {FORMATS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.ja}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="note">{svc.status}</p>
        {service === 'suno' && format !== 'doc' && (
          <div className="field">
            <span className="field-label">インストのときの Lyrics 欄</span>
            <div className="choice-row">
              <button type="button" className={`chip ${p.output.sunoInstrumentalLyrics === 'empty' ? 'on' : ''}`} onClick={() => setOut({ sunoInstrumentalLyrics: 'empty' })}>
                空欄（推奨とする第三者報告あり）
              </button>
              <button type="button" className={`chip ${p.output.sunoInstrumentalLyrics === 'tags' ? 'on' : ''}`} onClick={() => setOut({ sunoInstrumentalLyrics: 'tags' })}>
                構成タグのみ（未検証）
              </button>
              <Help>完全なインストゥルメンタルと、歌詞欄に構成タグを記載する方式の両立は公式に確認できていません（DR-04）。どちらが良いかは生成実験で確認してください。</Help>
            </div>
          </div>
        )}
      </div>

      {active.length > 0 && <ConflictPanel conflicts={conflicts} acks={p.acks} />}

      <div className="card">
        <div className="card-head">
          <h2>{FORMATS.find((f) => f.id === format)?.ja}</h2>
          <button type="button" className="btn small" onClick={() => copyText(all).then((ok) => toast(ok ? 'すべてコピーしました' : 'コピーできませんでした'))}>
            すべてコピー
          </button>
          <button type="button" className="btn small" onClick={() => download(`${safeName(p.name)}_${service}_${format}.txt`, all, 'text/plain')}>
            テキスト保存
          </button>
        </div>
        {out.fields.map((f) => {
          const n = [...f.text].length;
          const over = f.limit ? n > f.limit : false;
          return (
            <div key={f.key} className="out-field">
              <div className="out-head">
                <strong>{f.label}</strong>
                <span className={`count ${over ? 'over' : ''}`} aria-live="polite">
                  {n}
                  {f.limit ? ` / ${f.limit}` : ''}字
                </span>
                <button type="button" className="btn small" onClick={() => copyText(f.text).then((ok) => toast(ok ? `${f.label}をコピーしました` : 'コピーできませんでした'))} aria-label={`${f.label}をコピー`}>
                  コピー
                </button>
              </div>
              <textarea readOnly value={f.text} className={f.mono ? 'mono' : ''} rows={Math.min(18, Math.max(3, Math.ceil(n / 60) + f.text.split('\n').length))} aria-label={f.label} />
              {f.limit !== undefined && (
                <div className="limit-row">
                  <label>
                    上限
                    <input
                      type="number"
                      inputMode="numeric"
                      min={10}
                      max={100000}
                      value={f.limit}
                      onChange={(e) => update((d) => (d.output.limits[`${service}.${f.key}`] = Math.max(10, +e.target.value || 10)), { coalesce: 'limit' })}
                    />
                    字
                  </label>
                  <small>{f.limitNote}</small>
                  {p.output.limits[`${service}.${f.key}`] != null && (
                    <button type="button" className="link" onClick={() => update((d) => delete d.output.limits[`${service}.${f.key}`])}>
                      既定値に戻す
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {out.problems.length > 0 && (
        <div className="card">
          <h2>出力の確認</h2>
          <ul className="conflicts">
            {out.problems.map((x, i) => (
              <li key={i} className={x.level}>
                <span className={`badge ${x.level}`}>{LEVEL_LABEL[x.level]}</span> {x.msg}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <Disclosure summary={`省略・代替した情報（${out.omitted.length}件）`} defaultOpen={out.omitted.length > 0 && out.omitted.length < 6}>
          {out.omitted.length ? (
            <ul className="plain-list">
              {out.omitted.map((o, i) => (
                <li key={i}>
                  <span className="badge">{o.action}</span> {o.what} — <small>{o.why}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">省略した情報はありません。</p>
          )}
        </Disclosure>
        <Disclosure summary={`変換ログ（${out.log.length}件）`}>
          {out.log.length ? (
            <ul className="plain-list mono-list">
              {out.log.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          ) : (
            <p className="note">特記事項はありません。</p>
          )}
        </Disclosure>
        <Disclosure summary="注意事項" defaultOpen>
          <ul className="plain-list">
            {out.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
            <li>英語プロンプトが日本語より必ず優れているとは限りません（統合データの未検証仮説。英語優位を前提にしない）。</li>
            <li>優先順位：ジャンル→BPM/拍子→調性/旋法→感情→主楽器→伴奏/打楽器→構成→音響→除外（統合DB DR03-R-18、二次情報・未検証）。文字数を超える場合は P3→P2→P1 の順に削ります。</li>
          </ul>
        </Disclosure>
        {specData && (
          <Disclosure summary={`このサービスの仕様メモ（統合データ DR-04、確認日 ${specData.checked_date}）`}>
            <ul className="plain-list spec-list">
              {specData.spec_items.map((si: any, i: number) => (
                <li key={i}>
                  <span className={`badge ${/第三者|index|未確認/.test(si.evidence_type) || si.unverified || /第三者/.test(si.description) ? 'warn' : 'ok'}`}>{si.unverified ? '未確認' : si.evidence_type === '公式' && /第三者/.test(si.description) ? '公式＋第三者' : si.evidence_type}</span> {si.description}
                </li>
              ))}
            </ul>
            {service === 'stable' && <p className="note">※ 統合データの Stable Audio 比較表は Udio の内容と重複していたため表示していません（データ検証で検出）。</p>}
          </Disclosure>
        )}
      </div>
      {active.length === 0 && conflicts.length > 0 && <ConflictPanel conflicts={conflicts} acks={p.acks} collapsed />}
    </div>
  );
}

function ConflictPanel({ conflicts, acks, collapsed }: { conflicts: ReturnType<typeof checkConflicts>; acks: Record<string, boolean>; collapsed?: boolean }) {
  const body = (
    <ul className="conflicts">
      {(['error', 'warning', 'info'] as const).flatMap((lv) =>
        conflicts
          .filter((c) => c.level === lv)
          .map((c) => (
            <li key={c.key} className={`${c.level} ${acks[c.key] ? 'acked' : ''}`}>
              <div>
                <span className={`badge ${c.level}`}>{LEVEL_LABEL[c.level]}</span>
                {c.rule.startsWith('C') && <span className="badge mono">{c.rule}</span>} {c.msg}
                {c.hint && <small>{c.hint}</small>}
              </div>
              <div className="row-actions">
                {c.target && (
                  <button type="button" className="btn small" onClick={() => setScreen(c.target as Screen)}>
                    修正する
                  </button>
                )}
                <label className="check small">
                  <input type="checkbox" checked={!!acks[c.key]} onChange={(e) => update((d) => (e.target.checked ? (d.acks[c.key] = true) : delete d.acks[c.key]))} />
                  意図的に採用
                </label>
              </div>
            </li>
          )),
      )}
    </ul>
  );
  const e = conflicts.filter((c) => c.level === 'error' && !acks[c.key]).length;
  const w = conflicts.filter((c) => c.level === 'warning' && !acks[c.key]).length;
  const i = conflicts.filter((c) => c.level === 'info' && !acks[c.key]).length;
  return (
    <div className="card">
      {collapsed ? (
        <Disclosure summary={`矛盾チェック（すべて確認済み・参考 ${conflicts.length}件）`}>{body}</Disclosure>
      ) : (
        <>
          <div className="card-head">
            <h2>矛盾チェック</h2>
            <span className="note">
              エラー{e}・警告{w}・参考{i}
            </span>
            <Help>統合データの矛盾ルール（C1〜C8）と実装上の検査です。珍しい組み合わせを禁止するものではありません。意図的な場合は「意図的に採用」にすると件数から外れます。</Help>
          </div>
          {body}
        </>
      )}
    </div>
  );
}
