import type { ReactNode } from 'react';
import { getKB, jaName, enName, techniquesDisplay, relatedOf, REL_LABEL, TYPE_LABEL, THEORY_CAT_LABEL, SOURCE_METHOD_LABEL, PLAIN_SOURCE_LABEL, type KBItem } from '../data/kb';
import { AuditionButton, DemoButtons } from './Audio';
import { setScreen } from '../store/store';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="dl-row">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
const list = (xs?: string[] | null) => (xs && xs.length ? xs.join('、') : null);

export function ItemDetail({ it, compact, actions, onNavigate }: { it: KBItem; compact?: boolean; actions?: ReactNode; onNavigate?: (id: string) => void }) {
  const kb = getKB();
  const missing: string[] = [];
  const show = (label: string, v: ReactNode | null | undefined) => {
    if (v == null || v === '') {
      missing.push(label);
      return null;
    }
    return <Row label={label}>{v}</Row>;
  };
  const isIns = it.item_type === 'instrument';
  const rel = compact ? [] : relatedOf(kb, it.id);
  const sources = (it.source_ids || []).map((s) => kb.sources.get(s)).filter(Boolean);
  const cat = it.item_type === 'theory' ? THEORY_CAT_LABEL[it.category || ''] || it.subcategory : it.category;
  return (
    <div className="detail">
      <p className="detail-meta">
        <span className="badge type">{TYPE_LABEL[it.item_type]}</span>
        {cat && <span className="badge">{cat}</span>}
        {it.subcategory && it.item_type !== 'theory' && <span className="badge">{it.subcategory}</span>}
        <span className="badge mono">{it.id}</span>
        {it.certainty && <span className="badge">確実性：{it.certainty}</span>}
        {it.evidence_type?.length ? <span className="badge">根拠：{it.evidence_type.join('・')}</span> : null}
      </p>
      {isIns && (
        <div className="detail-audio">
          <AuditionButton insId={it.id} name={jaName(it)} />
        </div>
      )}
      {!isIns && <DemoButtons kbId={it.id} />}
      <dl className="dl">
        {show(isIns ? '楽器の基本説明' : 'やさしい説明', it.plain)}
        {it.plain && it.plain_source && it.plain_source !== 'existing' && <p className="note">※ {PLAIN_SOURCE_LABEL[it.plain_source] || it.plain_source}</p>}
        {show('専門的な説明', it.definition)}
        {show(isIns ? '音色の特徴' : '特徴', list(it.features))}
        {isIns && show('音域', it.range)}
        {show(isIns ? '感情・印象' : '印象', list(it.effects))}
        {show(isIns ? '得意なジャンル' : '関連ジャンル', list(it.genres))}
        {isIns && show('楽曲内での役割', list(it.roles))}
        {(isIns || it.techniques?.length) && show('代表的な演奏技法', list(techniquesDisplay(kb, it)))}
        {show(isIns ? '相性のよい楽器・組み合わせ' : '相性', list(it.compatible))}
        {show('使用上の注意', list(it.cautions))}
        {it.methods?.length ? <Row label="実現方法の例">{it.methods.join(' ／ ')}</Row> : null}
        {!compact && show('用途', list(it.uses))}
        {(it.origin_region || it.cultural_background) && <Row label="地域・文化">{[it.origin_region, it.cultural_background].filter(Boolean).join('／')}</Row>}
        {it.aliases?.length ? <Row label="別名">{it.aliases.join('、')}</Row> : null}
        {(it.prompt_en_list?.length || it.prompt_ja_list?.length) && (
          <Row label="プロンプト候補">
            <span lang="en">{(it.prompt_en_list || []).join(' / ')}</span>
            {it.prompt_ja_list?.length ? <span> ／ {it.prompt_ja_list.join(' / ')}</span> : null}
            <span className="badge warn">未検証</span>
          </Row>
        )}
      </dl>
      {missing.length > 0 && !compact && <p className="note">未収録（データなし）：{missing.join('、')}。推測では補っていません。</p>}
      {compact && missing.length > 0 && <p className="note">データ未収録の項目は表示していません。</p>}
      {!compact && (
        <>
          <h3 className="sub">出典・確認状況</h3>
          {sources.length ? (
            <ul className="sources">
              {sources.map((s) => (
                <li key={s!.id}>
                  <span className="badge mono">{s!.id}</span> <span className={`badge ${s!.method === 'search_index_only' || s!.method === 'unconfirmed_method' ? 'warn' : 'ok'}`}>{SOURCE_METHOD_LABEL[s!.method] || s!.method}</span>
                  <div className="src-text">{s!.text.replace(/https?:\/\/\S+/g, '').slice(0, 160)}</div>
                  {s!.urls[0] && (
                    <a href={s!.urls[0]} target="_blank" rel="noopener noreferrer">
                      出典ページ
                    </a>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">この項目には出典IDが記録されていません（未確認として扱います）。</p>
          )}
          {it.source_id_complemented && <p className="note">※ 出典IDは統合時に既存出典一覧の範囲内でカテゴリ対応により補完されたものです。</p>}
          <p className="note">音楽生成AIでの効果は未検証です（ai_verified: false）。感情と音楽技法の対応は傾向であり、断定ではありません。</p>
          {rel.length > 0 && (
            <>
              <h3 className="sub">関連項目</h3>
              <ul className="related">
                {rel.slice(0, 40).map(({ item, rel: rr }) => (
                  <li key={item.id}>
                    <button type="button" className="link" onClick={() => (onNavigate ? onNavigate(item.id) : setScreen('dictionary', item.id))}>
                      {jaName(item)}
                    </button>
                    <small>
                      {TYPE_LABEL[item.item_type]}
                      {rr.length ? `・${[...new Set(rr.map((r) => REL_LABEL[r.relation_type] || r.relation_type))].join('・')}` : ''}
                      {rr.some((r) => r.confidence === 'medium') ? '（確信度：中）' : ''}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {actions && <div className="detail-actions">{actions}</div>}
      {compact && <span className="sr-only">{enName(it)}</span>}
    </div>
  );
}
