'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { Empty, Tile } from '../ui';
import { dateTime, fmt } from '@/lib/format';
import { api, canDo, dayText, Field, useAct, WorkGate, type Me } from './Gate';
import { Labels, Paper, paperNo, paperTitle } from './Papers';
import { Scan } from './Scan';
import { Receive, Supplies, type Supply } from './Supplies';
import type { Task } from './Tasks';

type Vou = { id: number; kind: string; year: number; seq: number; created_at: string; task: string | null; person: string | null; source: string | null; n: number };

type Item = { id: number; code: string; name: string; category: string; serial: string; notes: string; state: 'ok' | 'repair' | 'lost'; loan_id: number | null; holder_id: number | null; holder: string; due_on: string; received_at: string | null; task: string; place: string; late: boolean; damages: number; next_booking: { task: string; from: string; to: string } | null };
type Mine = { loan_id: number; code: string; name: string; task: string; due_on: string; received_at: string | null; late: boolean };
type Dmg = { id: number; code?: string; name?: string; holder?: string; task: string; kind: string; description: string; recorded_at: string; recorded_by?: string; holder_comment: string | null; resolved_at: string | null; resolved_note?: string; resolved_by?: string };
type Hist = { loans: { id: number; out_at: string; in_at: string | null; in_condition: string | null; in_note: string | null; holder: string; task: string; out_by: string; in_by: string | null; out_note: string }[]; damages: Dmg[] };
const KIND: Record<string, string> = { repair: 'يحتاج صيانة', broken: 'تالف', missing: 'مفقود أو جزء منه مفقود' };

// نموذج الإرجاع: الحالة إجبارية، والضرر يظهر فقط إذا كانت غير سليمة.
function Return({ item, busy, onSave, onCancel }: { item: Item; busy: boolean; onSave: (b: object) => void; onCancel: () => void }) {
  const [cond, setCond] = useState(''), [kind, setKind] = useState('repair'), [note, setNote] = useState('');
  const okay = cond === 'ok' || (!!cond && note.trim().length >= 3);
  return (
    <div className="wsub">
      <div className="lbl2">حالة المعدة (إجباري)</div>
      <div className="seg">{[['ok', 'سليمة', 'check'], ['damaged', 'غير سليمة', 'alert'], ['lost', 'مفقودة', 'alert']].map(([k, t, i]) => <button key={k} className={cond === k ? 'on' : ''} onClick={() => setCond(k)}><Icon name={i} />{t}</button>)}</div>
      {cond === 'damaged' && <Field label="نوع الضرر"><select value={kind} onChange={e => setKind(e.target.value)}>{Object.entries(KIND).map(([k, t]) => <option key={k} value={k}>{k === 'missing' ? 'جزء مفقود' : t}</option>)}</select></Field>}
      {cond && cond !== 'ok' && <><Field label={cond === 'lost' ? 'كيف فُقدت؟ (إجباري)' : 'ما هو الضرر؟ (إجباري)'}><textarea rows={3} value={note} onChange={e => setNote(e.target.value)} /></Field>
        <p className="note">يُسجل تلقائياً: {dayText(new Date().toISOString())}، مهمة «{item.task}»، في عهدة {item.holder}.</p></>}
      <div className="wacts"><button className="btn" disabled={busy || !okay} onClick={() => onSave({ action: 'return', loan_id: item.loan_id, condition: cond, kind, note })}><Icon name="check" />حفظ الإرجاع</button><button className="btn ghost" onClick={onCancel}>إلغاء</button></div>
    </div>
  );
}

function ItemForm({ item, cats, busy, onSave, onCancel }: { item?: Item; cats: string[]; busy: boolean; onSave: (b: object) => void; onCancel: () => void }) {
  const [f, setF] = useState({ code: item?.code || '', name: item?.name || '', category: item?.category || '', serial: item?.serial || '', notes: item?.notes || '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <div className={item ? 'wsub' : 'card wform wide'}>
      {!item && <h3><span className="bubble"><Icon name="video" /></span>معدة جديدة</h3>}
      <div className="wgrid">
        <Field label="رقم المعدة (مثل CAM-03)"><input dir="ltr" value={f.code} onChange={set('code')} /></Field>
        <Field label="الاسم"><input value={f.name} onChange={set('name')} /></Field>
        <Field label="النوع"><input list="cats" value={f.category} onChange={set('category')} /></Field>
        <Field label="الرقم التسلسلي"><input dir="ltr" value={f.serial} onChange={set('serial')} /></Field>
      </div>
      <datalist id="cats">{[...new Set([...cats, 'كاميرات', 'عدسات', 'صوت', 'حوامل', 'إضاءة', 'بث'])].map(c => <option key={c} value={c} />)}</datalist>
      <Field label="الملحقات وملاحظات"><input value={f.notes} onChange={set('notes')} /></Field>
      <div className="wacts"><button className="btn" disabled={busy} onClick={() => onSave({ action: 'item', id: item?.id, ...f })}><Icon name="check" />حفظ</button><button className="btn ghost" onClick={onCancel}>إلغاء</button></div>
    </div>
  );
}

function Checkout({ items, tasks, me, busy, send, onDone }: { items: Item[]; tasks: Task[]; me: Me; busy: boolean; send: (b: object, done: string) => Promise<boolean>; onDone: () => void }) {
  const keeper = canDo(me, 'store');
  const list = tasks.filter(t => t.status === 'open' && (canDo(me, 'store', 'tasks') || t.members.some(m => m.user_id === me.id && m.roles.includes('gear'))));
  const [task, setTask] = useState(0), [pick, setPick] = useState<number[]>([]);
  const t = list.find(x => x.id === task);
  const holder = t?.members.find(m => m.roles.includes('gear'))?.name;
  const scan = (id: number) => { const i = items.find(x => x.id === id)!; if (i.state !== 'ok') return `${i.code} لا تخرج: في الصيانة أو مفقودة`; if (i.loan_id) return `${i.code} خارج المخزن عند ${i.holder}`; setPick(p => p.includes(id) ? p : [...p, id]); return `أُضيفت ${i.code} ${i.name}`; };
  const run = async (action: string, done: string) => { if (await send({ action, task_id: task, items: pick }, done)) { setPick([]); onDone(); } };
  return (
    <div className="card wform wide">
      <h3><span className="bubble"><Icon name="upload" /></span>{keeper ? 'تسليم أو حجز معدات' : 'حجز معدات لمهمة'}</h3>
      <Field label="المهمة"><select value={task} onChange={e => { const id = Number(e.target.value); setTask(id); setPick(list.find(x => x.id === id)?.booked.map(b => b.id) || []); }}><option value={0}>اختر المهمة</option>{list.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>
      {t && <p className="note">المعدات باسم <b>{holder}</b>، والإرجاع {dayText(t.gear_due)}.</p>}
      {t && <Scan items={items} onItem={scan} />}
      {t && <div className="wpick">{items.filter(i => i.state === 'ok').map(i => <button key={i.id} title={i.loan_id ? `عند ${i.holder}` : ''} className={`chip ${pick.includes(i.id) ? 'up' : ''}`} onClick={() => setPick(p => p.includes(i.id) ? p.filter(x => x !== i.id) : [...p, i.id])}>{pick.includes(i.id) && <Icon name="check" />}{i.code} {i.name}{i.loan_id ? ` (عند ${i.holder})` : ''}</button>)}</div>}
      <div className="wacts">
        {keeper && <button className="btn" disabled={busy || !task || !pick.length} onClick={() => run('checkout', `سُلّمت ${pick.length} قطع إلى ${holder}`)}><Icon name="upload" />تسليم الآن ({pick.length})</button>}
        <button className="btn ghost" disabled={busy || !task || !pick.length} onClick={() => run('book', 'تم الحجز')}><Icon name="calendar" />حجز فقط</button>
        {!!t?.booked.length && <button className="btn ghost" disabled={busy} onClick={() => send({ action: 'paper', kind: 'request', task_id: task }, 'صدر الطلب')}><Icon name="print" />طلب خروج للتوقيع ({t.booked.length} محجوزة)</button>}
        <button className="btn ghost" onClick={onDone}>إغلاق</button>
      </div>
    </div>
  );
}

function Damage({ d }: { d: Dmg }) {
  return (
    <div className={`wdmg ${d.resolved_at ? 'done' : ''}`}>
      <b>{d.code ? `${d.code} ${d.name}: ` : ''}{d.description}</b>
      <small>{KIND[d.kind]}، {dateTime(d.recorded_at)}، أثناء مهمة «{d.task}»{d.holder ? `، في عهدة ${d.holder}` : ''}{d.recorded_by ? `، سجله ${d.recorded_by}` : ''}</small>
      {d.holder_comment && <small>توضيح صاحب العهدة: {d.holder_comment}</small>}
      {d.resolved_at && <small className="wgood">أُصلح {dateTime(d.resolved_at)}{d.resolved_note ? `: ${d.resolved_note}` : ''}</small>}
    </div>
  );
}

function Shelf({ me }: { me: Me }) {
  const [d, setD] = useState<{ items: Item[]; mine: Mine[]; damages: Dmg[]; supplies: Supply[]; vouchers: Vou[] } | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [open, setOpen] = useState<{ id: number; mode: 'return' | 'edit' | 'history' | 'repair' } | null>(null);
  const [panel, setPanel] = useState<'new' | 'out' | 'in' | null>(null);
  const [tab, setTab] = useState<'gear' | 'supplies' | 'papers'>('gear');
  const [paper, setPaper] = useState(0), [labels, setLabels] = useState<Item[] | null>(null), [users, setUsers] = useState<{ id: number; name: string }[]>([]);
  const [hist, setHist] = useState<Hist | null>(null);
  const [find, setFind] = useState(''), [filter, setFilter] = useState('all'), [fix, setFix] = useState('');
  const load = useCallback(async () => { const [s, t] = await Promise.all([api('/api/store'), api('/api/tasks')]); setD(s); setTasks(t.tasks); setUsers((await api('/api/users')).users.filter((x: any) => x.active !== false)); }, []);
  const closePaper = useCallback(() => setPaper(0), []), closeLabels = useCallback(() => setLabels(null), []);
  const { busy, act, note } = useAct(load);
  useEffect(() => { act(load, '').catch(() => {}); /* eslint-disable-next-line */ }, [load]);
  // العملية التي تصدر ورقة تفتح معاينتها للطباعة.
  const send = (b: object, done?: string) => act(async () => { const r = await api('/api/store', b); if (r.voucher) setPaper(r.voucher); return r; }, done);
  if (!d) return <>{note}</>;
  const keeper = canDo(me, 'store'), sees = canDo(me, 'store', 'tasks');
  const st = (i: Item) => i.loan_id ? (i.late ? 'late' : 'out') : i.state === 'ok' ? 'in' : 'repair';
  const count = (f: (i: Item) => boolean) => fmt(d.items.filter(f).length);
  const words = find.trim().toLowerCase();
  const list = d.items.filter(i => (filter === 'all' || st(i) === filter || (filter === 'out' && st(i) === 'late')) && (!words || `${i.code} ${i.name} ${i.category} ${i.serial} ${i.holder || ''}`.toLowerCase().includes(words)));
  const toggle = async (id: number, mode: NonNullable<typeof open>['mode']) => {
    if (open?.id === id && open.mode === mode) return setOpen(null);
    setHist(null); setFix(''); setOpen({ id, mode });
    if (mode === 'history') await api(`/api/store?item=${id}`).then(setHist, () => {});
  };
  const scanned = (id: number) => {
    const i = d.items.find(x => x.id === id)!;
    setTab('gear'); setFilter('all'); setFind(i.code);
    if (keeper && i.loan_id) { setHist(null); setOpen({ id, mode: 'return' }); } else setOpen(null);
    return i.loan_id ? `${i.code} ${i.name}: عند ${i.holder}` : `${i.code} ${i.name}: ${i.state === 'ok' ? 'في المخزن' : 'صيانة أو مفقودة'}`;
  };
  const pending = d.mine.filter(m => !m.received_at);
  const canBook = keeper || canDo(me, 'tasks') || tasks.some(t => t.status === 'open' && t.members.some(m => m.user_id === me.id && m.roles.includes('gear')));
  return (
    <>
      {note}
      {!!d.mine.length && <div className="card wcard"><h3><span className="bubble gold"><Icon name="user" /></span>في عهدتي ({fmt(d.mine.length)})</h3>
        {d.mine.map(m => <p className="wline" key={m.loan_id}><b>{m.code} {m.name}</b><span>{m.task}</span><span className={m.late ? 'wbad' : ''}>{m.late ? 'متأخرة منذ ' : 'الإرجاع '}{dayText(m.due_on)}</span>{!m.received_at && <span className="chip st-unclear">لم تؤكد الاستلام</span>}</p>)}
        {!!pending.length && <div className="wacts"><button className="btn" disabled={busy} onClick={() => send({ action: 'received', loans: pending.map(m => m.loan_id) }, 'أُكد الاستلام')}><Icon name="check" />استلمت ({pending.length})</button></div>}</div>}
      {!!d.damages.length && <div className="card wcard"><h3><span className="bubble red"><Icon name="alert" /></span>أضرار مسجلة على عهدتي</h3>
        {d.damages.map(x => <div key={x.id}><Damage d={x} />{!x.holder_comment && <button className="chip" onClick={() => { const text = prompt('توضيحك (مرة واحدة):'); if (text?.trim()) send({ action: 'comment', id: x.id, text }, 'أُضيف التوضيح'); }}><Icon name="comment" />أضف توضيحاً</button>}</div>)}</div>}
      {!!paper && <Paper id={paper} onClose={closePaper} />}
      {labels && <Labels items={labels} onClose={closeLabels} />}
      <div className="seg">{([['gear', 'المعدات', 'video'], ['supplies', 'المواد بالكمية', 'layers'], ['papers', 'الأذونات', 'file']] as const).map(([k, t, i]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon name={i} />{t}{k === 'supplies' && d.supplies.some(s => s.low) ? ' !' : ''}</button>)}</div>
      {keeper && tab !== 'papers' && panel === 'in' && <Receive supplies={d.supplies} cats={[...d.items.map(i => i.category), 'كاميرات', 'عدسات', 'صوت', 'حوامل', 'إضاءة', 'بث']} busy={busy} send={send} onClose={() => setPanel(null)} />}
      {tab === 'supplies' && <>{keeper && panel !== 'in' && <div className="wacts"><button className="btn" onClick={() => setPanel('in')}><Icon name="download" />دخول بضاعة</button></div>}
        <Supplies supplies={d.supplies} users={users} tasks={tasks} keeper={keeper} sees={sees} busy={busy} send={send} /></>}
      {tab === 'papers' && <>{!d.vouchers.length && <Empty>لا توجد أذونات بعد. تصدر تلقائياً مع التسليم والدخول والصرف.</Empty>}
        {sees && <div className="wacts"><select className="wsel" value={0} aria-label="محضر إرجاع لمهمة" onChange={e => Number(e.target.value) && send({ action: 'paper', kind: 'return', task_id: Number(e.target.value) }, 'صدر المحضر')}><option value={0}>محضر إرجاع لمهمة…</option>{tasks.filter(t => t.gear.length).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>}
        <div className="list">{d.vouchers.map(v => <div className="card wcard" key={v.id}><div className="wline"><b>{paperTitle(v.kind)} <span dir="ltr">{paperNo(v)}</span></b><span>{v.task || v.source || v.person}</span><span>{fmt(v.n)} بند</span><span>{dateTime(v.created_at)}</span><button className="chip" onClick={() => setPaper(v.id)}><Icon name="print" />عرض وطباعة</button></div></div>)}</div></>}
      {tab === 'gear' && <>
      <div className="tiles t4">
        <Tile icon="layers" label="كل المعدات" value={fmt(d.items.length)} />
        <Tile icon="check" label="في المخزن" value={count(i => st(i) === 'in')} />
        <Tile icon="upload" cls="gold" label="خارج المخزن" value={count(i => !!i.loan_id)} extra={d.items.some(i => i.late) && <span className="chip down">{count(i => i.late)} متأخرة</span>} />
        <Tile icon="gear" cls="red" label="صيانة أو مفقودة" value={count(i => i.state !== 'ok')} />
      </div>
      <div className="wacts">
        {canBook && panel !== 'out' && <button className="btn" onClick={() => setPanel('out')}><Icon name="upload" />{keeper ? 'تسليم أو حجز' : 'حجز معدات'}</button>}
        {keeper && panel !== 'new' && <button className="btn ghost" onClick={() => setPanel('new')}><Icon name="video" />معدة جديدة</button>}
        {keeper && panel !== 'in' && <button className="btn ghost" onClick={() => setPanel('in')}><Icon name="download" />دخول بضاعة</button>}
        {keeper && !!list.length && <button className="btn ghost" onClick={() => setLabels(list)}><Icon name="qr" />ملصقات QR ({fmt(list.length)})</button>}
      </div>
      {panel === 'out' && <Checkout items={d.items} tasks={tasks} me={me} busy={busy} send={send} onDone={() => setPanel(null)} />}
      {panel === 'new' && <ItemForm cats={d.items.map(i => i.category)} busy={busy} onCancel={() => setPanel(null)} onSave={async b => { if (await send(b, 'أُضيفت المعدة')) setPanel(null); }} />}
      {panel !== 'out' && <Scan items={d.items} onItem={scanned} />}
      <div className="field"><Icon name="search" /><input placeholder="ابحث برقم المعدة أو اسمها أو اسم الموظف" value={find} onChange={e => setFind(e.target.value)} /></div>
      <div className="seg">{[['all', 'الكل'], ['in', 'في المخزن'], ['out', 'خارج المخزن'], ['late', 'متأخرة'], ['repair', 'صيانة']].map(([k, t]) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{t}</button>)}</div>
      {!list.length && <Empty>لا توجد معدات هنا.</Empty>}
      <div className="list">{list.map(i => {
        const s = st(i), mode = open?.id === i.id ? open.mode : null;
        return (
          <div className="card wcard" key={i.id}>
            <h3><span className="wcode" dir="ltr">{i.code}</span>{i.name}<span className={`chip ${s === 'in' ? 'up' : s === 'out' ? 'st-unclear' : 'down'}`}>{s === 'in' ? 'في المخزن' : s === 'out' ? 'خارج المخزن' : s === 'late' ? 'متأخرة' : i.state === 'lost' ? 'مفقودة' : 'صيانة'}</span></h3>
            {i.loan_id ? <p className="wline"><span>عند <b>{i.holder}</b></span><span>مهمة «{i.task}»{i.place ? ` في ${i.place}` : ''}</span><span>الإرجاع {dayText(i.due_on)}</span>{!i.received_at && <span className="chip">لم يؤكد الاستلام</span>}</p>
              : <p className="wline"><span>{i.category}</span>{i.serial && <span dir="ltr">{i.serial}</span>}{i.notes && <span>{i.notes}</span>}</p>}
            {i.next_booking && <p className="wline"><span><Icon name="calendar" />محجوزة لمهمة «{i.next_booking.task}» من {dayText(i.next_booking.from)}</span></p>}
            <div className="wacts">
              {keeper && i.loan_id && <button className="btn" onClick={() => toggle(i.id, 'return')}><Icon name="download" />إرجاع</button>}
              {keeper && !i.loan_id && i.state !== 'ok' && <button className="btn" onClick={() => toggle(i.id, 'repair')}><Icon name="check" />{i.state === 'lost' ? 'وُجدت' : 'انتهت الصيانة'}</button>}
              {sees && <button className="btn ghost" onClick={() => toggle(i.id, 'history')}><Icon name="clock" />السجل{i.damages ? ` (${fmt(i.damages)} ضرر)` : ''}</button>}
              {keeper && <button className="btn ghost" onClick={() => setLabels([i])}><Icon name="qr" />ملصق</button>}
              {keeper && <button className="btn ghost" onClick={() => toggle(i.id, 'edit')}><Icon name="pen" />تعديل</button>}
            </div>
            {mode === 'return' && <Return item={i} busy={busy} onCancel={() => setOpen(null)} onSave={async b => { if (await send(b, `سُجل إرجاع ${i.code}`)) setOpen(null); }} />}
            {mode === 'edit' && <><ItemForm item={i} cats={d.items.map(x => x.category)} busy={busy} onCancel={() => setOpen(null)} onSave={async b => { if (await send(b, 'حُفظ التعديل')) setOpen(null); }} />
              {!i.loan_id && <button className="chip down" onClick={() => confirm(`إخراج ${i.code} من الخدمة نهائياً؟ سجلها يبقى محفوظاً.`) && send({ action: 'retire', id: i.id }, 'أُخرجت من الخدمة')}>إخراج من الخدمة</button>}</>}
            {mode === 'repair' && <div className="wsub"><Field label="ماذا تم؟ (إجباري)"><input value={fix} onChange={e => setFix(e.target.value)} /></Field><div className="wacts"><button className="btn" disabled={busy || fix.trim().length < 3} onClick={async () => { if (await send({ action: 'repaired', id: i.id, note: fix }, 'رجعت متاحة')) setOpen(null); }}>حفظ</button></div></div>}
            {mode === 'history' && <div className="wsub">{!hist ? 'جارٍ التحميل…' : <>
              {!hist.loans.length && <Empty>لم تخرج هذه المعدة بعد.</Empty>}
              {hist.damages.map(x => <Damage key={x.id} d={x} />)}
              {hist.loans.map(l => <p className="wline" key={l.id}><b>{l.holder}</b><span>{l.task}</span><span>خرجت {dateTime(l.out_at)} (سلّمها {l.out_by})</span><span>{l.in_at ? `رجعت ${dateTime(l.in_at)}: ${l.in_condition === 'ok' ? 'سليمة' : l.in_condition === 'lost' ? 'مفقودة' : 'غير سليمة'} (فحصها ${l.in_by})` : 'لم ترجع بعد'}</span></p>)}</>}</div>}
          </div>
        );
      })}</div>
      </>}
    </>
  );
}
export const Store = () => <WorkGate>{me => <Shelf me={me} />}</WorkGate>;
