import { useMemo, useState } from 'react';
import { getKB } from '../data/kb';
import { update, toast } from '../store/store';
import type { ConsultSettings, ReferenceSong } from '../model/types';
import { uid } from '../model/defaults';
import { buildConsult, acquisition, ACQ_LABEL, SCOPES, PURPOSES_C, REF_ELEMENTS, FIXABLE, fixedItems } from '../engine/consult';
import { SERVICES } from '../engine/prompt';
import { exportProject } from '../model/migrate';
import { useProject, Disclosure, Help, copyText, download, safeName } from './common';

export function Consult() {
  const kb = getKB();
  const p = useProject();
  const c = p.consult;
  const set = (patch: Partial<ConsultSettings>, coalesce?: string) => update((d) => Object.assign(d.consult, patch), coalesce ? { coalesce } : {});
  const res = useMemo(() => buildConsult(kb, p), [kb, p]);
  const acq = useMemo(() => acquisition(p), [p]);
  const counts = acq.reduce<Record<string, number>>((a, x) => ((a[x.state] = (a[x.state] || 0) + 1), a), {});
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const locked = fixedItems({ ...p, consult: { ...c, fixed: [] } });
  return (
    <div className="consult">
      <div className="card">
        <div className="card-head">
          <h2>AIアレンジ相談</h2>
          <Help>
            今の楽曲設計と相談内容を、ChatGPT・Claude・Gemini などに貼り付けて使える指示書にまとめます。このアプリ自体は外部のAIに接続せず、送信もしません。コピーして、使いたいAIのチャット欄に貼り付けてください。
          </Help>
        </div>
        <p className="note">設計は編集中のプロジェクトから自動で取り込みます。相談用に入力し直す必要はありません。</p>
        <Disclosure summary={`楽曲設計の取得状況：指定あり ${counts.set || 0}・おまかせ ${counts.auto || 0}・指定なし ${counts.unset || 0}${counts.none ? `・なし ${counts.none}` : ''}${counts.off ? `・無効化中 ${counts.off}` : ''}／楽器 ${p.tracks.length}・区間 ${p.sections.length}`}>
          <ul className="acq-list">
            {acq.map((a) => (
              <li key={a.label}>
                <span className={`badge acq-${a.state}`}>{ACQ_LABEL[a.state]}</span> {a.label}
                {a.value && <small>：{a.value}</small>}
              </li>
            ))}
          </ul>
          <p className="note">区間ごとの値は、継承・上書きを反映した実効値として出力します（「区間で指定」「全体から継承」を明記）。</p>
        </Disclosure>
      </div>

      <div className="card">
        <div className="field">
          <span className="field-label" id="scope-l">
            変更許可範囲
          </span>
          <div className="scope-list" role="radiogroup" aria-labelledby="scope-l">
            {SCOPES.map((s) => (
              <label key={s.id} className={`scope ${c.scope === s.id ? 'on' : ''}`}>
                <input type="radio" name="consult-scope" checked={c.scope === s.id} onChange={() => set({ scope: s.id })} />
                <span>
                  <strong>{s.ja}</strong>
                  {s.id === 'adjust' && <small>（初期値）</small>}
                  <small className="block">{s.plain}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
        <Disclosure summary={`変更しないでほしい項目（固定）${c.fixed.length + locked.length ? `：${c.fixed.length + locked.length}件` : ''}`}>
          <div className="choice-row">
            {FIXABLE.map((f) => (
              <button key={f.id} type="button" className={`chip ${c.fixed.includes(f.id) ? 'on' : ''}`} aria-pressed={c.fixed.includes(f.id)} onClick={() => set({ fixed: toggle(c.fixed, f.id) })}>
                {f.ja}
              </button>
            ))}
          </div>
          {locked.length > 0 && <p className="note">ランダム生成で🔒固定中の項目も固定として伝えます：{locked.join('、')}</p>}
          <p className="note">固定した項目は、どの許可範囲でも変更しないよう指示します。</p>
        </Disclosure>
      </div>

      <div className="card">
        <div className="field">
          <span className="field-label">相談目的（複数可）</span>
          <div className="choice-row">
            {PURPOSES_C.map((x) => (
              <button key={x.id} type="button" className={`chip ${c.purposes.includes(x.id) ? 'on' : ''}`} aria-pressed={c.purposes.includes(x.id)} onClick={() => set({ purposes: toggle(c.purposes, x.id) })}>
                {x.ja}
              </button>
            ))}
          </div>
          <label className="row2">
            その他（自由入力）
            <input value={c.otherPurpose} onChange={(e) => set({ otherPurpose: e.target.value }, 'c-other')} placeholder="例：ボス戦の第二形態用に変化させたい" />
          </label>
        </div>
        <div className="row2">
          <label>
            対象サービス
            <select value={c.service} onChange={(e) => set({ service: e.target.value })}>
              {SERVICES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            作ってほしいプロンプトの言語
            <select value={c.promptLang} onChange={(e) => set({ promptLang: e.target.value as ConsultSettings['promptLang'] })}>
              <option value="en">英語</option>
              <option value="ja">日本語</option>
              <option value="both">英語と日本語の両方</option>
            </select>
          </label>
        </div>
        <p className="note">対象サービスの入力欄・文字数の目安・未確認点も指示書に含めます。回答の解説は日本語を指定しています。</p>
      </div>

      <div className="card">
        <Disclosure summary={`参考楽曲（任意）${c.references.length ? `：${c.references.length}曲` : ''}`}>
          <p className="note">URLから音源を取得・解析することはしません。外部AIが確認できない場合は「確認した」と言わないよう指示し、旋律の複製ではなく一般的な特徴を取り入れたオリジナル曲を目指すよう伝えます。</p>
          {c.references.map((r, i) => (
            <RefCard key={r.id} r={r} index={i} />
          ))}
          <button
            type="button"
            className="btn"
            onClick={() => update((d) => d.consult.references.push({ id: uid('ref'), title: '', artist: '', url: '', range: '', elements: [], note: '' }))}
          >
            ＋ 参考楽曲を追加
          </button>
        </Disclosure>
      </div>

      <div className="card">
        <label className="field">
          <span className="field-label">追加要望・生成結果のフィードバック</span>
          <textarea
            rows={4}
            value={c.request}
            onChange={(e) => set({ request: e.target.value }, 'c-req')}
            placeholder={'例：後半をもっと壮大にしたい。ハープは絶対に残してほしい。\n生成結果のテンポが速すぎた。指定していない歌声が入ってしまった。'}
          />
        </label>
        <Disclosure summary="添付する情報">
          <label className="check">
            <input type="checkbox" checked={c.attachDirect} onChange={(e) => set({ attachDirect: e.target.checked })} />
            現在の直接出力プロンプトを添付する（改善の出発点として）
          </label>
          <label className="check">
            <input type="checkbox" checked={c.attachJson} onChange={(e) => set({ attachJson: e.target.checked })} />
            楽曲設計JSONを添付する（長くなります）
          </label>
          <p className="note">
            AIが調整後の設計をJSONで返した場合は、「保存プロジェクト」の「JSONを貼り付けて読み込む」で別プロジェクトとして取り込めます（形式が合わないものは読み込みを拒否します）。差分比較・自動反映は今後の拡張候補です。
          </p>
        </Disclosure>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>相談用の指示書（プレビュー）</h2>
          <span className="count">{res.chars.toLocaleString()}字</span>
        </div>
        <div className="btn-row">
          <button type="button" className="btn primary" onClick={() => copyText(res.text).then((ok) => toast(ok ? '指示書をコピーしました。使いたいAIに貼り付けてください' : 'コピーできませんでした'))}>
            指示書をコピー
          </button>
          <button type="button" className="btn" onClick={() => download(`${safeName(p.global.title || p.name)}_AIアレンジ相談.md`, res.text, 'text/markdown')}>
            テキスト保存
          </button>
          <button type="button" className="btn" onClick={() => copyText(exportProject(p)).then((ok) => toast(ok ? '設計JSONをコピーしました' : 'コピーできませんでした'))}>
            設計JSONだけコピー
          </button>
        </div>
        <textarea readOnly className="mono consult-preview" value={res.text} rows={18} aria-label="相談用の指示書" />
        <p className="note">外部AIの回答の正確さ・生成AIの指示追随性は保証されません。回答の採否は利用者が判断してください。</p>
      </div>
    </div>
  );
}

function RefCard({ r, index }: { r: ReferenceSong; index: number }) {
  const set = (patch: Partial<ReferenceSong>, k?: string) =>
    update((d) => Object.assign(d.consult.references.find((x) => x.id === r.id)!, patch), k ? { coalesce: `ref:${r.id}:${k}` } : {});
  const field = (label: string, key: 'title' | 'artist' | 'url' | 'range', ph: string, type = 'text') => (
    <label>
      {label}
      <input type={type} value={r[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<ReferenceSong>, key)} placeholder={ph} inputMode={type === 'url' ? 'url' : undefined} />
    </label>
  );
  return (
    <fieldset className="ref-card">
      <legend>参考{index + 1}</legend>
      <div className="row2">
        {field('楽曲名', 'title', '曲名')}
        {field('作曲家・アーティスト名', 'artist', '名前')}
        {field('参考URL', 'url', 'https://…', 'url')}
        {field('参考にしたい時間帯・区間', 'range', '例：1:20〜1:50、サビ')}
      </div>
      <div className="field">
        <span className="field-label">参考にしたい要素</span>
        <div className="choice-row">
          {REF_ELEMENTS.map((e) => (
            <button key={e.id} type="button" className={`chip ${r.elements.includes(e.id) ? 'on' : ''}`} aria-pressed={r.elements.includes(e.id)} onClick={() => set({ elements: r.elements.includes(e.id) ? r.elements.filter((x) => x !== e.id) : [...r.elements, e.id] })}>
              {e.ja}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span className="field-label">自由記述</span>
        <textarea rows={2} value={r.note} onChange={(e) => set({ note: e.target.value }, 'note')} placeholder="例：弦のピチカートが跳ねる感じ、低音が少しずつ増えていく構成" />
      </label>
      <button type="button" className="btn small danger" onClick={() => update((d) => (d.consult.references = d.consult.references.filter((x) => x.id !== r.id)))}>
        この参考楽曲を削除
      </button>
    </fieldset>
  );
}
