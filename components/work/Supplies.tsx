'use client';
import { useState } from 'react';
import { Icon } from '../Icon';
import { Empty } from '../ui';
import { dateTime, fmt } from '@/lib/format';
import { api, Field } from './Gate';

export type Supply = { id: number; name: string; unit: string; min_qty: number; qty: number; low: boolean };
export type Send = (b: object, done?: string) => Promise<boolean>;
type Move = { id: number; delta: number; left_qty: number; kind: string; note: string; at: string; by_name: string; person: string | null; source: string | null; task: string | null };

// إذن دخول: معدات برقمها ومواد بالكمية، في ورقة واحدة.
type L = { type: 'item' | 'supply'; code: string; name: string; category: string; serial: string; qty: string; unit: string };
const blank = (type: L['type']): L => ({ type, code: '', name: '', category: '', serial: '', qty: '1', unit: 'قطعة' });
export function Receive({ supplies, cats, busy, send, onClose }: { supplies: Supply[]; cats: string[]; busy: boolean; send: Send; onClose: () => void }) {
  const [h, setH] = useState({ source: '', ref: '', note: '' }), [lines, setLines] = useState<L[]>([blank('item')]);
  const set = (i: number, k: keyof L, v: string) => setLines(l => l.map((x, n) => n === i ? { ...x, [k]: v } : x));
  const F = ({ i, k, label, ltr, list }: { i: number; k: keyof L; label: string; ltr?: boolean; list?: string }) => Field({ label, children: <input dir={ltr ? 'ltr' : undefined} list={list} inputMode={k === 'qty' ? 'numeric' : undefined} value={lines[i][k]} onChange={e => set(i, k, e.target.value)} /> });
  return (
    <div className="card wform wide">
      <h3><span className="bubble"><Icon name="download" /></span>دخول بضاعة</h3>
      <div className="wgrid"><Field label="المصدر (المورّد أو الجهة)"><input value={h.source} onChange={e => setH({ ...h, source: e.target.value })} /></Field>
        <Field label="رقم الفاتورة أو المراسلة"><input value={h.ref} onChange={e => setH({ ...h, ref: e.target.value })} /></Field></div>
      {lines.map((l, i) => (
        <div className="wrow" key={i}><b>{i + 1}. {l.type === 'item' ? 'معدة' : 'مادة بالكمية'} {lines.length > 1 && <button className="chip down" onClick={() => setLines(lines.filter((_, n) => n !== i))}>حذف</button>}</b>
          <div className="wgrid">{l.type === 'item' ? <>{F({ i, k: 'code', label: 'رقم المعدة', ltr: true })}{F({ i, k: 'name', label: 'الاسم' })}{F({ i, k: 'category', label: 'النوع', list: 'rcats' })}{F({ i, k: 'serial', label: 'الرقم التسلسلي', ltr: true })}</>
            : <>{F({ i, k: 'name', label: 'المادة', list: 'rsup' })}{F({ i, k: 'qty', label: 'الكمية', ltr: true })}{F({ i, k: 'unit', label: 'الوحدة' })}</>}</div></div>
      ))}
      <datalist id="rsup">{supplies.map(s => <option key={s.id} value={s.name} />)}</datalist>
      <datalist id="rcats">{[...new Set(cats)].map(c => <option key={c} value={c} />)}</datalist>
      <div className="wacts"><button className="chip" onClick={() => setLines([...lines, blank('item')])}>+ معدة</button><button className="chip" onClick={() => setLines([...lines, blank('supply')])}>+ مادة بالكمية</button></div>
      <Field label="ملاحظات"><input value={h.note} onChange={e => setH({ ...h, note: e.target.value })} /></Field>
      <div className="wacts"><button className="btn" disabled={busy} onClick={async () => { if (await send({ action: 'receive', ...h, lines }, 'سُجل الدخول')) onClose(); }}><Icon name="check" />حفظ وإصدار الإذن</button><button className="btn ghost" onClick={onClose}>إلغاء</button></div>
    </div>
  );
}

export function Supplies({ supplies, users, tasks, keeper, sees, busy, send }: { supplies: Supply[]; users: { id: number; name: string }[]; tasks: { id: number; title: string; status: string }[]; keeper: boolean; sees: boolean; busy: boolean; send: Send }) {
  const [cart, setCart] = useState<Record<number, string>>({}), [to, setTo] = useState({ user_id: 0, task_id: 0 });
  const [open, setOpen] = useState<{ id: number; mode: 'count' | 'edit' | 'moves' } | null>(null), [moves, setMoves] = useState<Move[] | null>(null);
  const [f, setF] = useState({ qty: '', note: '', name: '', unit: '', min_qty: '' });
  const lines = Object.entries(cart).filter(([, n]) => Number(n) > 0).map(([id, n]) => ({ supply_id: Number(id), qty: Number(n) }));
  const show = async (s: Supply, mode: 'count' | 'edit' | 'moves') => {
    if (open?.id === s.id && open.mode === mode) return setOpen(null);
    setOpen({ id: s.id, mode }); setMoves(null); setF({ qty: '', note: '', name: s.name, unit: s.unit, min_qty: String(s.min_qty) });
    if (mode === 'moves') await api(`/api/store?supply=${s.id}`).then(r => setMoves(r.moves), () => {});
  };
  return (
    <>
      {!supplies.length && <Empty>لا توجد مواد بعد. أضفها من «دخول بضاعة».</Empty>}
      <div className="list">{supplies.map(s => (
        <div className="card wcard" key={s.id}>
          <h3>{s.name}<span className={`chip ${s.low ? 'down' : 'up'}`}>{fmt(s.qty)} {s.unit}</span>{s.low && <span className="wbad" style={{ fontSize: 13 }}>{s.qty ? 'قاربت تنتهي' : 'انتهت'}</span>}</h3>
          <div className="wacts">
            {keeper && <input className="wqty" inputMode="numeric" aria-label={`كمية الصرف من ${s.name}`} placeholder="كمية الصرف" value={cart[s.id] || ''} onChange={e => setCart({ ...cart, [s.id]: e.target.value.replace(/\D/g, '') })} />}
            {sees && <button className="btn ghost" onClick={() => show(s, 'moves')}><Icon name="clock" />الحركة</button>}
            {keeper && <button className="btn ghost" onClick={() => show(s, 'count')}><Icon name="list" />جرد</button>}
            {keeper && <button className="btn ghost" onClick={() => show(s, 'edit')}><Icon name="pen" />تعديل</button>}
          </div>
          {open?.id === s.id && open.mode === 'moves' && <div className="wsub">{!moves ? 'جارٍ التحميل…' : moves.map(m => <p className="wline" key={m.id}><b className={m.delta > 0 ? 'wgood' : 'wbad'} dir="ltr">{m.delta > 0 ? '+' : ''}{m.delta}</b><span>{m.kind === 'in' ? `دخول من ${m.source}` : m.kind === 'out' ? `صرف إلى ${m.person}${m.task ? ` لمهمة «${m.task}»` : ''}` : `جرد: ${m.note}`}</span><span>الباقي {fmt(m.left_qty)}</span><span>{dateTime(m.at)}، {m.by_name}</span></p>)}</div>}
          {open?.id === s.id && open.mode === 'count' && <div className="wsub"><div className="wgrid"><Field label="الموجود فعلاً بعد العد"><input inputMode="numeric" value={f.qty} onChange={e => setF({ ...f, qty: e.target.value })} /></Field><Field label="سبب الفرق"><input value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field></div>
            <div className="wacts"><button className="btn" disabled={busy || f.qty === ''} onClick={async () => { if (await send({ action: 'count', id: s.id, qty: f.qty, note: f.note }, 'سُجل الجرد')) setOpen(null); }}>حفظ</button></div></div>}
          {open?.id === s.id && open.mode === 'edit' && <div className="wsub"><div className="wgrid"><Field label="الاسم"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field label="الوحدة"><input value={f.unit} onChange={e => setF({ ...f, unit: e.target.value })} /></Field><Field label="نبّهني عندما يبقى"><input inputMode="numeric" value={f.min_qty} onChange={e => setF({ ...f, min_qty: e.target.value })} /></Field></div>
            <div className="wacts"><button className="btn" disabled={busy} onClick={async () => { if (await send({ action: 'supply', id: s.id, name: f.name, unit: f.unit, min_qty: f.min_qty }, 'حُفظ التعديل')) setOpen(null); }}>حفظ</button></div></div>}
        </div>))}</div>
      {keeper && !!lines.length && <div className="card wform wide"><h3><span className="bubble"><Icon name="upload" /></span>صرف {lines.length} من المواد</h3>
        <div className="wgrid"><Field label="المستلم"><select value={to.user_id} onChange={e => setTo({ ...to, user_id: Number(e.target.value) })}><option value={0}>اختر الموظف</option>{users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
          <Field label="المهمة (اختياري)"><select value={to.task_id} onChange={e => setTo({ ...to, task_id: Number(e.target.value) })}><option value={0}>بدون مهمة</option>{tasks.filter(t => t.status === 'open').map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></Field></div>
        <div className="wacts"><button className="btn" disabled={busy || !to.user_id} onClick={async () => { if (await send({ action: 'issue', ...to, lines }, 'تم الصرف')) setCart({}); }}><Icon name="check" />صرف وإصدار الإذن</button></div></div>}
    </>
  );
}
