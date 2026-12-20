import { useMemo, useState } from 'react';
import { getKB, searchItems, refFromItem, type KBItem } from '../data/kb';
import { update, toast, ask } from '../store/store';
import { addTrack, removeTrack, roleFromKB, instrumentTracks } from '../model/ops';
import { ItemRow, useProject, Section, Help } from './common';
import { StatusBadge } from './Audio';
import { instrumentAudio } from '../audio/engine';
import { ROLES } from '../data/vocab';
import type { Role } from '../model/types';

const ROLE_FILTER: { id: Role; re: RegExp }[] = [
  { id: 'lead', re: /主旋律|旋律|全役割/ },
  { id: 'counter', re: /対旋律|内声/ },
  { id: 'harmony', re: /伴奏|和声/ },
  { id: 'bass', re: /低音/ },
  { id: 'rhythm', re: /リズム/ },
  { id: 'pad', re: /背景|装飾|複層/ },
];

export function InstrumentLibrary() {
  const kb = getKB();
  const p = useProject();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('');
  const [role, setRole] = useState<Role | ''>('');
  const [audioOnly, setAudioOnly] = useState(false);
  const [onlySelected, setOnlySelected] = useState(false);
  const [free, setFree] = useState('');
  const cats = Object.keys(kb.taxonomy.instrument);
  const selected = new Set(p.tracks.map((t) => t.instrument.id).filter(Boolean));
  const list = useMemo(() => {
    let xs = searchItems(kb, q, { types: ['instrument'] });
    if (cat) xs = xs.filter((i) => i.category === cat);
    if (role) {
      const re = ROLE_FILTER.find((r) => r.id === role)!.re;
      xs = xs.filter((i) => (i.roles || []).some((r) => re.test(r)));
    }
    if (audioOnly) xs = xs.filter((i) => instrumentAudio(i.id).status !== 'none');
    if (onlySelected) xs = xs.filter((i) => selected.has(i.id));
    return xs;
  }, [kb, q, cat, role, audioOnly, onlySelected, p.tracks]);

  const toggle = async (it: KBItem) => {
    const tracks = instrumentTracks(p, it.id);
    if (!tracks.length) {
      update((d) => {
        const r = roleFromKB(it.roles);
        const hasLead = d.tracks.some((t) => t.role === 'lead');
        addTrack(d, refFromItem(it), r === 'lead' && hasLead ? 'counter' : r);
      });
      return;
    }
    const detailed = tracks.some((t) => Object.keys(t.settings).length) || tracks.length > 1 || Object.keys(p.cells).some((k) => tracks.some((t) => k.startsWith(t.id + '|')));
    if (detailed && !(await ask(`${it.name_ja}のトラック（${tracks.length}つ）と、区間ごとの設定を削除します。よろしいですか？（元に戻すで復元できます）`))) return;
    update((d) => tracks.forEach((t) => removeTrack(d, t.id)));
  };
  return (
    <div className="screen library">
      <Section title="96種類の楽器から選ぶ" id="lib" help="チェックで編成に追加（楽器構成エディターのトラックになります）。「詳細」は説明を開くだけで、選択状態は変わりません。試聴音源がない楽器も選べます。">
        <div className="filters">
          <label className="search">
            <span className="sr-only">楽器を検索</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="名前・英語名・別名・感覚語（透明感、キラキラ、重厚、素朴…）" />
          </label>
          <div className="choice-row scroll" aria-label="楽器分類">
            <button type="button" className={`chip ${!cat ? 'on' : ''}`} onClick={() => setCat('')}>
              すべて
            </button>
            {cats.map((c) => (
              <button key={c} type="button" className={`chip ${cat === c ? 'on' : ''}`} aria-pressed={cat === c} onClick={() => setCat(cat === c ? '' : c)}>
                {c}
                <small>{kb.taxonomy.instrument[c].length}</small>
              </button>
            ))}
          </div>
          <div className="choice-row scroll" aria-label="得意な役割">
            <span className="note">役割：</span>
            {ROLES.map((r) => (
              <button key={r.id} type="button" className={`chip ${role === r.id ? 'on' : ''}`} aria-pressed={role === r.id} onClick={() => setRole(role === r.id ? '' : r.id)}>
                {r.ja}
              </button>
            ))}
          </div>
          <div className="choice-row">
            <label className="check">
              <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)} />
              試聴できる楽器のみ
            </label>
            <label className="check">
              <input type="checkbox" checked={onlySelected} onChange={(e) => setOnlySelected(e.target.checked)} />
              選択中のみ（{selected.size}）
            </label>
            <Help label="分類について">分類は統合DBの楽器分類（擦弦・撥弦・木管・気鳴・膜鳴・体鳴・電鳴など）です。感覚語は印象・特徴の記述から検索します。</Help>
          </div>
        </div>
        <p className="note" aria-live="polite">
          {list.length}件を表示
        </p>
        <ul className="item-list">
          {list.map((it) => (
            <ItemRow key={it.id} it={it} checked={selected.has(it.id)} onToggle={() => toggle(it)} extra={<StatusBadge insId={it.id} />} />
          ))}
        </ul>
      </Section>
      <Section title="一覧にない楽器を追加" id="free-ins">
        <form
          className="free-input"
          onSubmit={(e) => {
            e.preventDefault();
            const t = free.trim();
            if (!t) return;
            update((d) => addTrack(d, { text: t }, d.tracks.some((x) => x.role === 'lead') ? 'harmony' : 'lead'));
            setFree('');
            toast(`「${t}」を追加しました（自由入力・試聴なし）`);
          }}
        >
          <label>
            <span>楽器名（自由入力）</span>
            <input value={free} onChange={(e) => setFree(e.target.value)} placeholder="例：カリンバ、オルゴール" />
          </label>
          <button className="btn" type="submit">
            追加
          </button>
        </form>
        <p className="note">自由入力の楽器は統合DBの説明・試聴がありません。プロンプトには入力した名前がそのまま出力されます。</p>
      </Section>
    </div>
  );
}
