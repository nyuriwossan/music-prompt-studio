import { useMemo, useState } from 'react';
import { getKB, TYPE_LABEL } from '../data/kb';
import { recommend, applyProposal, FAMILY_LABEL, type Proposal } from '../engine/recommend';
import { update, toast } from '../store/store';
import { Section, Sheet, useProject, Help } from './common';
import { ROLES, TEMPO_FEELS } from '../data/vocab';

export function Recommend() {
  const kb = getKB();
  const p = useProject();
  const [shown, setShown] = useState(false);
  const [applying, setApplying] = useState<Proposal | null>(null);
  const res = useMemo(() => (shown ? recommend(kb, p) : null), [shown, p, kb]);
  return (
    <Section
      title="おすすめ音楽設計"
      id="recommend"
      help={
        <>
          選んだ感情・情景・場面などから、統合DBのプリセット・感情の実現方法・関連関係を使って、方向性の違う設計案を最大3つ提示します。
          <strong>ルールベースの提案</strong>で、AIがその場で作曲・生成しているわけではありません。感情と技法の対応は傾向で、断定ではありません。
        </>
      }
    >
      {!shown ? (
        <button type="button" className="btn primary" onClick={() => setShown(true)}>
          設計案を見る
        </button>
      ) : (
        <>
          {res?.message && <p className="note">{res.message}</p>}
          <div className="proposals">
            {res?.proposals.map((pr, i) => (
              <article key={pr.key} className="proposal">
                <header>
                  <span className="badge">案{i + 1}・{FAMILY_LABEL[pr.family]}</span>
                  <h3>{pr.title}</h3>
                  <p>{pr.plain}</p>
                </header>
                <dl className="dl tight">
                  {pr.instruments.length > 0 && (
                    <div className="dl-row">
                      <dt>楽器編成</dt>
                      <dd>{pr.instruments.map((x) => `${x.ref.text}（${ROLES.find((r) => r.id === x.role)?.ja}）`).join('、')}</dd>
                    </div>
                  )}
                  {pr.genres.length > 0 && (
                    <div className="dl-row">
                      <dt>ジャンル</dt>
                      <dd>{pr.genres.map((g) => g.text).join('、')}</dd>
                    </div>
                  )}
                  {(pr.bpm || pr.tempoFeel) && (
                    <div className="dl-row">
                      <dt>テンポ</dt>
                      <dd>
                        {pr.tempoFeel && TEMPO_FEELS.find((t) => t.id === pr.tempoFeel)?.ja}
                        {pr.bpm ? `（${pr.bpm} BPM）` : ''}
                      </dd>
                    </div>
                  )}
                  {pr.theory.length > 0 && (
                    <div className="dl-row">
                      <dt>音楽理論上の特徴</dt>
                      <dd>{pr.theory.join('、')}</dd>
                    </div>
                  )}
                  {pr.techniques.length > 0 && (
                    <div className="dl-row">
                      <dt>演奏技法</dt>
                      <dd>{pr.techniques.map((t) => t.text).join('、')}</dd>
                    </div>
                  )}
                  {pr.structureText && (
                    <div className="dl-row">
                      <dt>楽曲構成</dt>
                      <dd>{pr.structureText}</dd>
                    </div>
                  )}
                  <div className="dl-row">
                    <dt>提案理由</dt>
                    <dd>
                      <ul className="plain-list">
                        {pr.reasons.slice(0, 4).map((r, j) => (
                          <li key={j}>{r}</li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                  <div className="dl-row">
                    <dt>根拠</dt>
                    <dd>
                      {pr.origin.kind === 'preset' ? `統合DB ${TYPE_LABEL.preset} ${pr.origin.id}` : `統合DB 感情 ${pr.origin.id} の実現方法`}
                      {pr.evidence.type.length ? `／根拠種別：${pr.evidence.type.join('・')}` : ''}
                      {pr.evidence.certainty ? `／確実性：${pr.evidence.certainty}` : ''}
                      {pr.evidence.sources.length ? `／出典 ${pr.evidence.sources.join(', ')}` : '／出典ID未記録'}
                      <span className="badge warn">未検証</span>
                    </dd>
                  </div>
                  {pr.cautions.length > 0 && (
                    <div className="dl-row">
                      <dt>注意</dt>
                      <dd>{pr.cautions.join('、')}</dd>
                    </div>
                  )}
                </dl>
                <button type="button" className="btn primary" onClick={() => setApplying(pr)}>
                  この案を採用する…
                </button>
              </article>
            ))}
          </div>
          <button type="button" className="btn ghost small" onClick={() => setShown(false)}>
            閉じる
          </button>
        </>
      )}
      {applying && <ApplyDialog pr={applying} onClose={() => setApplying(null)} />}
    </Section>
  );
}

function ApplyDialog({ pr, onClose }: { pr: Proposal; onClose: () => void }) {
  const p = useProject();
  const [addIns, setAddIns] = useState(true);
  const preview = applyProposal(structuredClone(p), pr, { addInstruments: addIns, dryRun: true });
  return (
    <Sheet title={`「${pr.title}」を採用`} onClose={onClose}>
      <p className="note">「おまかせ」の項目だけに反映します。自分で指定した項目・「指定なし」の項目は上書きしません。採用後はすべて編集できます。</p>
      <label className="check">
        <input type="checkbox" checked={addIns} onChange={(e) => setAddIns(e.target.checked)} />
        提案の楽器を編成に追加する（既にある楽器は追加しません）
      </label>
      <ul className="apply-list">
        {preview.map((c, i) => (
          <li key={i} className={c.applied ? 'ok' : 'skip'}>
            <span aria-hidden>{c.applied ? '✓' : '—'}</span> {c.label}：{c.value}
            {!c.applied && c.why && <small>（{c.why}）</small>}
          </li>
        ))}
        {!preview.length && <li>反映できる項目がありません</li>}
      </ul>
      <div className="btn-row">
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            update((d) => {
              applyProposal(d, pr, { addInstruments: addIns });
            });
            toast('設計案を反映しました（↶で戻せます）');
            onClose();
          }}
        >
          反映する
        </button>
        <button type="button" className="btn ghost" onClick={onClose}>
          やめる
        </button>
      </div>
      <Help label="採用のルール">統合DBのルール DR03-R-03（1感情につき複数案を提示し選択させる）に基づく設計です。</Help>
    </Sheet>
  );
}
