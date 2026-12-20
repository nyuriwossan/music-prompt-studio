import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Field, FieldMode, Ref, UiMode } from '../model/types';
import { getKB, jaName, enName, searchItems, itemVisibleInMode, type KBItem, refFromItem } from '../data/kb';
import { update, useStore, getState } from '../store/store';
import { F } from '../model/defaults';
import { ItemDetail } from './ItemDetail';

export const useProject = () => useStore((s) => s.project);
export const useMode = () => useStore((s) => s.settings.mode);

export function Section({ title, children, help, id, right }: { title: string; children: ReactNode; help?: ReactNode; id?: string; right?: ReactNode }) {
  return (
    <section className="card" id={id} aria-labelledby={id ? id + '-h' : undefined}>
      <div className="card-head">
        <h2 id={id ? id + '-h' : undefined}>{title}</h2>
        {right}
        {help && <Help>{help}</Help>}
      </div>
      {children}
    </section>
  );
}

export function Help({ children, label = 'ヘルプ' }: { children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="help">
      <button type="button" className="icon-btn help-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} aria-label={label}>
        ?
      </button>
      {open && (
        <div id={id} className="help-pop" role="note">
          {children}
        </div>
      )}
    </span>
  );
}

export function Disclosure({ summary, children, defaultOpen = false, className = '' }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className={`disclosure ${className}`}>
      <button type="button" className="disclosure-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span className="chev" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
        {summary}
      </button>
      {open && (
        <div id={id} className="disclosure-body">
          {children}
        </div>
      )}
    </div>
  );
}

export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('sheet-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('sheet-open');
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="btn ghost" onClick={onClose} data-autofocus>
            閉じる
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

const MODE_TEXT: Record<FieldMode, string> = { auto: 'おまかせ', unset: '指定なし', none: 'なし', set: '指定する', inherit: '継承' };
const MODE_HELP: Record<FieldMode, string> = {
  auto: '設計エンジンの提案（おすすめ設計など）で埋めてよい。プロンプトには明示しない',
  unset: 'プロンプトに明示しない（提案でも埋めない）',
  none: 'その要素を使わない',
  set: '自分で指定する',
  inherit: '全体設定（または前の設定）をそのまま使う',
};

export function ModePills({ value, modes, onChange, label }: { value: FieldMode; modes: FieldMode[]; onChange: (m: FieldMode) => void; label: string }) {
  return (
    <div className="pills" role="radiogroup" aria-label={`${label}の指定方法`}>
      {modes.map((m) => (
        <button key={m} type="button" role="radio" aria-checked={value === m} className={`pill ${value === m ? 'on' : ''} pill-${m}`} title={MODE_HELP[m]} onClick={() => onChange(m)}>
          {MODE_TEXT[m]}
        </button>
      ))}
    </div>
  );
}

export function LockBtn({ path }: { path: string }) {
  const locked = useStore((s) => !!s.project.locks[path]);
  return (
    <button
      type="button"
      className={`icon-btn lock ${locked ? 'on' : ''}`}
      aria-pressed={locked}
      aria-label={locked ? 'ランダム生成で固定中（タップで解除）' : 'ランダム生成で変更しないよう固定'}
      title={locked ? '固定中' : '固定する'}
      onClick={() => update((d) => (locked ? delete d.locks[path] : (d.locks[path] = true)))}
    >
      {locked ? '🔒' : '🔓'}
    </button>
  );
}

export interface ChoiceOpt {
  id: string;
  ja: string;
  plain?: string;
}
/** 単一選択の項目（おまかせ／指定なし／（なし）／選択肢） */
export function ChoiceField<T extends string | number>({
  label, field, options, onChange, modes = ['auto', 'unset'], help, lockPath, hiddenNote,
}: {
  label: string;
  field: Field<T>;
  options: ChoiceOpt[];
  onChange: (f: Field<T>) => void;
  modes?: FieldMode[];
  help?: ReactNode;
  lockPath?: string;
  hiddenNote?: string;
}) {
  return (
    <div className="field">
      <div className="field-head">
        <span className="field-label">{label}</span>
        {lockPath && <LockBtn path={lockPath} />}
        {help && <Help>{help}</Help>}
        {field.off && <span className="badge warn">無効化中</span>}
      </div>
      <div className="choice-row" role="radiogroup" aria-label={label}>
        {modes.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={field.m === m} className={`chip mode ${field.m === m ? 'on' : ''}`} title={MODE_HELP[m]} onClick={() => onChange({ m })}>
            {MODE_TEXT[m]}
          </button>
        ))}
        {options.map((o) => {
          const on = field.m === 'set' && String(field.v) === String(o.id);
          return (
            <button key={o.id} type="button" role="radio" aria-checked={on} className={`chip ${on ? 'on' : ''}`} title={o.plain} onClick={() => onChange({ m: 'set', v: o.id as T })}>
              {o.ja}
            </button>
          );
        })}
      </div>
      {hiddenNote && <p className="note">{hiddenNote}</p>}
    </div>
  );
}

/** 統合DB項目の複数選択（自由入力可） */
export function RefField({
  label, field, onChange, types, filter, allowFree = true, modes = ['auto', 'unset'], help, lockPath, placeholder, max,
}: {
  label: string;
  field: Field<Ref[]>;
  onChange: (f: Field<Ref[]>) => void;
  types: string[];
  filter?: (it: KBItem) => boolean;
  allowFree?: boolean;
  modes?: FieldMode[];
  help?: ReactNode;
  lockPath?: string;
  placeholder?: string;
  max?: number;
}) {
  const [picking, setPicking] = useState(false);
  const refs = field.m === 'set' ? field.v || [] : [];
  const setRefs = (v: Ref[]) => onChange(v.length ? { m: 'set', v } : { m: field.m === 'set' ? 'auto' : field.m });
  return (
    <div className="field">
      <div className="field-head">
        <span className="field-label">{label}</span>
        {lockPath && <LockBtn path={lockPath} />}
        {help && <Help>{help}</Help>}
        {field.off && <span className="badge warn">無効化中</span>}
      </div>
      <div className="choice-row">
        {modes.map((m) => (
          <button key={m} type="button" className={`chip mode ${field.m === m && !(m === 'set') ? 'on' : ''}`} aria-pressed={field.m === m} title={MODE_HELP[m]} onClick={() => onChange({ m })}>
            {MODE_TEXT[m]}
          </button>
        ))}
        {refs.map((r, i) => (
          <span key={(r.id || r.text) + i} className={`chip on removable ${i === 0 && refs.length > 1 ? 'primary' : ''}`}>
            {i === 0 && refs.length > 1 && <span className="sr-only">主：</span>}
            {r.text}
            {!r.id && <span className="free-tag">自由入力</span>}
            <button type="button" className="x" aria-label={`${r.text}を外す`} onClick={() => setRefs(refs.filter((_, j) => j !== i))}>
              ×
            </button>
          </span>
        ))}
        <button type="button" className="chip add" onClick={() => setPicking(true)} aria-haspopup="dialog">
          ＋ 選ぶ
        </button>
      </div>
      {refs.length > 1 && <p className="note">先頭が主（強く反映）、2番目以降は副として扱います。</p>}
      {picking && (
        <RefPicker
          title={label}
          types={types}
          filter={filter}
          selected={refs}
          allowFree={allowFree}
          placeholder={placeholder}
          max={max}
          onClose={() => setPicking(false)}
          onChange={(v) => setRefs(v)}
        />
      )}
    </div>
  );
}

export function RefPicker({ title, types, filter, selected, onChange, onClose, allowFree, placeholder, max }: {
  title: string;
  types: string[];
  filter?: (it: KBItem) => boolean;
  selected: Ref[];
  onChange: (v: Ref[]) => void;
  onClose: () => void;
  allowFree?: boolean;
  placeholder?: string;
  max?: number;
}) {
  const kb = getKB();
  const mode = getState().settings.mode as UiMode;
  const [q, setQ] = useState('');
  const [free, setFree] = useState('');
  const [showAll, setShowAll] = useState(false);
  const base = searchItems(kb, q, { types }).filter((it) => (!filter || filter(it)) && (showAll || itemVisibleInMode(it, mode)));
  const hiddenCount = searchItems(kb, q, { types }).filter((it) => (!filter || filter(it)) && !itemVisibleInMode(it, mode)).length;
  const sel = new Set(selected.map((r) => r.id || r.text));
  const toggle = (it: KBItem) => {
    if (sel.has(it.id)) onChange(selected.filter((r) => r.id !== it.id));
    else {
      if (max && selected.length >= max) return;
      onChange([...selected, refFromItem(it)]);
    }
  };
  return (
    <Sheet title={`${title}を選ぶ`} onClose={onClose}>
      <label className="search">
        <span className="sr-only">検索</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder || '日本語・英語・感覚語（例：切ない、キラキラ）で検索'} />
      </label>
      {hiddenCount > 0 && !showAll && (
        <button type="button" className="btn small ghost" onClick={() => setShowAll(true)}>
          上位モード向けの項目も表示（{hiddenCount}件）
        </button>
      )}
      <ul className="item-list" aria-label="候補">
        {base.map((it) => (
          <ItemRow key={it.id} it={it} checked={sel.has(it.id)} onToggle={() => toggle(it)} />
        ))}
        {!base.length && <li className="empty">該当する項目がありません</li>}
      </ul>
      {allowFree && (
        <form
          className="free-input"
          onSubmit={(e) => {
            e.preventDefault();
            const t = free.trim();
            if (!t) return;
            onChange([...selected, { text: t }]);
            setFree('');
          }}
        >
          <label>
            <span>一覧にないものを自由入力</span>
            <input value={free} onChange={(e) => setFree(e.target.value)} placeholder="例：オルゴール、雨音" />
          </label>
          <button className="btn" type="submit">
            追加
          </button>
          <p className="note">自由入力はプロンプトに原文のまま出力されます（自動翻訳しません）。</p>
        </form>
      )}
    </Sheet>
  );
}

/** 一覧の1行：チェック｜名前（英語名小）｜詳細ボタン。詳細ボタンは選択状態を変えない */
export function ItemRow({ it, checked, onToggle, extra }: { it: KBItem; checked: boolean; onToggle: () => void; extra?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className={`item-row ${checked ? 'checked' : ''}`}>
      <div className="item-line">
        <label className="item-check">
          <input type="checkbox" checked={checked} onChange={onToggle} />
          <span className="item-name">
            {jaName(it)}
            {enName(it) && <small lang="en">{enName(it)}</small>}
          </span>
        </label>
        {extra}
        <button type="button" className="btn small detail-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          詳細
        </button>
      </div>
      {open && (
        <div id={id} className="item-detail">
          <ItemDetail it={it} compact />
        </div>
      )}
    </li>
  );
}

export function TextField({ label, value, onChange, multiline, placeholder, help, coalesce }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string; help?: ReactNode; coalesce?: string }) {
  const id = useId();
  return (
    <div className="field">
      <div className="field-head">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        {help && <Help>{help}</Help>}
      </div>
      {multiline ? (
        <textarea id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} rows={4} />
      ) : (
        <input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

export function NumberField({ label, field, onChange, min, max, step = 1, unit, modes = ['auto', 'unset'], help, lockPath }: { label: string; field: Field<number>; onChange: (f: Field<number>) => void; min: number; max: number; step?: number; unit?: string; modes?: FieldMode[]; help?: ReactNode; lockPath?: string }) {
  const id = useId();
  return (
    <div className="field">
      <div className="field-head">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        {lockPath && <LockBtn path={lockPath} />}
        {help && <Help>{help}</Help>}
        {field.off && <span className="badge warn">無効化中</span>}
      </div>
      <div className="choice-row">
        {modes.map((m) => (
          <button key={m} type="button" className={`chip mode ${field.m === m ? 'on' : ''}`} aria-pressed={field.m === m} onClick={() => onChange({ m })}>
            {MODE_TEXT[m]}
          </button>
        ))}
        <span className={`num ${field.m === 'set' ? 'on' : ''}`}>
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            value={field.m === 'set' && field.v !== undefined ? field.v : ''}
            placeholder="数値"
            onChange={(e) => {
              const v = e.target.value === '' ? undefined : Number(e.target.value);
              onChange(v === undefined || isNaN(v) ? { m: 'auto' } : { m: 'set', v: Math.max(min, Math.min(max, v)) });
            }}
          />
          {unit && <span className="unit">{unit}</span>}
        </span>
      </div>
    </div>
  );
}

export function Badge({ kind, children }: { kind: string; children: ReactNode }) {
  return <span className={`badge ${kind}`}>{children}</span>;
}

export function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text));
  return Promise.resolve(fallbackCopy(text));
}
function fallbackCopy(text: string) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {}
  document.body.removeChild(ta);
  return ok;
}
export function download(name: string, text: string, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 500);
}
export const safeName = (s: string) => s.replace(/[\\/:*?"<>|&#'()]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'project';

export { F };
