import { useEffect, useMemo, useState } from 'react';
import { getKB, searchItems, jaName, enName, TYPE_LABEL, THEORY_CAT_LABEL, refFromItem, SCENE_WLD, itemVisibleInMode, type KBItem } from '../data/kb';
import { update, useStore, toast } from '../store/store';
import { ItemDetail } from './ItemDetail';
import { AuditionLab } from './Audio';
import { useMode, Help } from './common';
import { F } from '../model/defaults';
import { addTrack, roleFromKB } from '../model/ops';
import { presetProposal, applyProposal } from '../engine/recommend';
import type { Project, Ref } from '../model/types';
import { MODE_LABEL } from '../model/modes';
import { demosForItem } from '../audio/demos';

const TYPES = Object.keys(TYPE_LABEL);

/** 辞典の項目を制作中の楽曲へ追加（種別に応じた設定項目へ） */
export function addItemToProject(it: KBItem): string {
  const ref = refFromItem(it);
  let where = '';
  update((d: Project) => {
    const g = d.global;
    const push = (k: keyof typeof g, label: string) => {
      const f: any = g[k];
      const cur: Ref[] = f.m === 'set' ? f.v || [] : [];
      if (!cur.some((r) => r.id === it.id)) (g as any)[k] = F.set([...cur, ref]);
      where = label;
    };
    switch (it.item_type) {
      case 'instrument': {
        const r = roleFromKB(it.roles);
        addTrack(d, ref, r === 'lead' && d.tracks.some((t) => t.role === 'lead') ? 'counter' : r);
        where = '楽器編成';
        break;
      }
      case 'emotion': push('emotions', '感情・印象'); break;
      case 'genre': push('genres', 'ジャンル'); break;
      case 'technique': push('techniques', '演奏技法（専門設定）'); break;
      case 'ensemble': push('ensembleRefs', '楽器編成（典型的な編成）'); break;
      case 'scene': push('usage', '使用場面'); break;
      case 'character': push('character', 'キャラクター'); break;
      case 'world': SCENE_WLD.includes(it.id) ? push('scene', '情景') : push('world', '世界観'); break;
      case 'non_western_theory': ['NWT-010', 'NWT-016', 'NWT-017', 'NWT-022', 'NWT-023', 'NWT-025', 'NWT-026', 'NWT-030'].includes(it.id) ? push('rhythm', 'リズムパターン（専門設定）') : push('scales', '音階・旋法（専門設定）'); break;
      case 'theory': {
        const c = it.category;
        if (c === 'A') ['A-01', 'A-02', 'A-03', 'A-04', 'A-05', 'A-06', 'A-07', 'A-08'].includes(it.id) ? push('scales', '音階・旋法（専門設定）') : push('harmonyRefs', '和声（専門設定）');
        else if (c === 'B') push('rhythm', 'リズムパターン（専門設定）');
        else if (c === 'C') push('melody', '旋律の特徴（専門設定）');
        else if (c === 'D' || c === 'E') push('form', '構成・編曲の理論項目（専門設定）');
        else if (c === 'F') ['F-01', 'F-02', 'F-06'].includes(it.id) ? push('dynamics', 'ダイナミクス（専門設定）') : push('articulation', 'アーティキュレーション（専門設定）');
        else if (c === 'G') push('production', '音響・ミキシング表現（専門設定）');
        break;
      }
      case 'preset': {
        const kb = getKB();
        applyProposal(d, presetProposal(kb, it), { addInstruments: d.tracks.length === 0 });
        where = '各設定（おまかせの項目のみ）';
        break;
      }
    }
  });
  toast(`「${jaName(it)}」を${where}に追加しました`);
  return where;
}

export function Dictionary() {
  const kb = getKB();
  const mode = useMode();
  const focus = useStore((s) => s.dictFocus);
  const [tab, setTab] = useState<'dict' | 'lab'>('dict');
  const [q, setQ] = useState('');
  const [type, setType] = useState<string>('');
  const [cat, setCat] = useState('');
  const [audioOnly, setAudioOnly] = useState(false);
  const [modeOnly, setModeOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(focus || null);
  useEffect(() => {
    if (focus) {
      setTab('dict');
      setOpenId(focus);
      setQ('');
      setType('');
      setCat('');
      setTimeout(() => document.getElementById(`dict-${focus}`)?.scrollIntoView({ block: 'start' }), 50);
    }
  }, [focus]);
  const cats = useMemo(() => (type ? [...new Set((kb.byType[type] || []).map((i) => (type === 'non_western_theory' ? i.subcategory : i.category) || ''))].filter(Boolean) : []), [type, kb]);
  const list = useMemo(() => {
    let xs = searchItems(kb, q, { types: type ? [type] : undefined });
    if (cat) xs = xs.filter((i) => (type === 'non_western_theory' ? i.subcategory : i.category) === cat);
    if (audioOnly) xs = xs.filter((i) => (i.item_type === 'instrument' ? kb.audio.instruments[i.id] && kb.audio.instruments[i.id].status !== 'none' : demosForItem(i.id).length > 0));
    if (modeOnly) xs = xs.filter((i) => itemVisibleInMode(i, mode));
    if (focus && openId === focus && !q && !type) {
      const f = xs.find((x) => x.id === focus);
      if (f) xs = [f, ...xs.filter((x) => x !== f)];
    }
    return xs;
  }, [kb, q, type, cat, audioOnly, modeOnly, mode, focus, openId]);
  return (
    <div className="screen dictionary">
      <div className="seg" role="tablist" aria-label="辞典の表示">
        <button type="button" role="tab" aria-selected={tab === 'dict'} className={tab === 'dict' ? 'on' : ''} onClick={() => setTab('dict')}>
          音楽知識辞典（{kb.items.length}項目）
        </button>
        <button type="button" role="tab" aria-selected={tab === 'lab'} className={tab === 'lab' ? 'on' : ''} onClick={() => setTab('lab')}>
          試聴ラボ（耳で比べる）
        </button>
      </div>
      {tab === 'lab' ? (
        <div className="card">
          <AuditionLab />
        </div>
      ) : (
        <div className="card">
          <div className="filters">
            <label className="search">
              <span className="sr-only">辞典を検索</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="日本語・英語・感覚語で検索（例：切ない、Dorian、キラキラ）" />
            </label>
            <div className="choice-row scroll" aria-label="種類">
              <button type="button" className={`chip ${!type ? 'on' : ''}`} onClick={() => (setType(''), setCat(''))}>
                すべて
              </button>
              {TYPES.map((t) => (
                <button key={t} type="button" className={`chip ${type === t ? 'on' : ''}`} aria-pressed={type === t} onClick={() => (setType(type === t ? '' : t), setCat(''))}>
                  {TYPE_LABEL[t]}
                  <small>{kb.byType[t]?.length}</small>
                </button>
              ))}
            </div>
            {cats.length > 1 && (
              <div className="choice-row scroll" aria-label="分類">
                {cats.map((c) => (
                  <button key={c} type="button" className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(cat === c ? '' : c)}>
                    {type === 'theory' ? THEORY_CAT_LABEL[c] || c : c}
                  </button>
                ))}
              </div>
            )}
            <div className="choice-row">
              <label className="check">
                <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)} />
                試聴できる項目のみ
              </label>
              <label className="check">
                <input type="checkbox" checked={modeOnly} onChange={(e) => setModeOnly(e.target.checked)} />
                {MODE_LABEL[mode]}モード向けの項目のみ
              </label>
              <Help>統合DBの全499項目を閲覧できます。説明は「詳細」で展開します。出典の確認状況（本文確認済み／検索結果のみ等）も表示します。全プロンプト候補は生成AIでの効果が未検証です。</Help>
            </div>
          </div>
          <p className="note" aria-live="polite">
            {list.length}件
          </p>
          <ul className="item-list dict-list">
            {list.slice(0, 300).map((it) => (
              <li key={it.id} id={`dict-${it.id}`} className="item-row">
                <div className="item-line">
                  <span className="item-name">
                    {jaName(it)}
                    {enName(it) && <small lang="en">{enName(it)}</small>}
                  </span>
                  <span className="badge type">{TYPE_LABEL[it.item_type]}</span>
                  <button type="button" className="btn small detail-btn" aria-expanded={openId === it.id} onClick={() => setOpenId(openId === it.id ? null : it.id)}>
                    詳細
                  </button>
                </div>
                {openId === it.id && (
                  <div className="item-detail">
                    <ItemDetail
                      it={it}
                      onNavigate={(id) => {
                        setOpenId(id);
                        setQ('');
                        setType('');
                        setTimeout(() => document.getElementById(`dict-${id}`)?.scrollIntoView({ block: 'start' }), 50);
                      }}
                      actions={
                        <button type="button" className="btn primary" onClick={() => addItemToProject(it)}>
                          制作中の楽曲に追加
                        </button>
                      }
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {list.length > 300 && <p className="note">先頭300件を表示しています。検索や種類で絞り込んでください。</p>}
        </div>
      )}
    </div>
  );
}
