'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { Empty } from '../ui';
import { api, canDo, Field, useAct, WorkGate } from './Gate';

const PERMS: [string, string][] = [['admin', 'مدير'], ['tasks', 'منسق المهام'], ['store', 'أمين المخزن']];
type U = { id: number; username: string; name: string; perms: string[]; active: boolean; must_change: boolean; telegram_id: string | null };

function Row({ u, busy, send }: { u: U; busy: boolean; send: (b: object, done: string) => Promise<boolean> }) {
  const [f, setF] = useState({ name: u.name, perms: u.perms, telegram_id: u.telegram_id || '', active: u.active });
  return (
    <div className="card wcard">
      <h3><span className="bubble"><Icon name="user" /></span>{u.name}<span className="chip" dir="ltr">{u.username}</span>{!u.active && <span className="chip down">موقوف</span>}{u.must_change && <span className="chip st-unclear">لم يغيّر كلمة السر المؤقتة</span>}</h3>
      <div className="wgrid"><Field label="الاسم"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="رقمه في تليجرام (للتذكير)"><input dir="ltr" inputMode="numeric" value={f.telegram_id} onChange={e => setF({ ...f, telegram_id: e.target.value })} /></Field></div>
      <Perms value={f.perms} onChange={perms => setF({ ...f, perms })} />
      <div className="wacts">
        <button className="btn" disabled={busy} onClick={() => send({ action: 'update', id: u.id, ...f }, 'تم الحفظ')}><Icon name="check" />حفظ</button>
        <button className="btn ghost" disabled={busy} onClick={() => confirm(`كلمة سر مؤقتة جديدة لـ ${u.name}؟ سيخرج من كل أجهزته.`) && send({ action: 'reset', id: u.id }, '')}><Icon name="key" />كلمة سر جديدة</button>
        <button className="btn ghost" disabled={busy} onClick={() => confirm(u.active ? `إيقاف حساب ${u.name}؟` : `تفعيل حساب ${u.name}؟`) && send({ action: 'update', id: u.id, ...f, active: !u.active }, 'تم')}>{u.active ? 'إيقاف الحساب' : 'تفعيل الحساب'}</button>
      </div>
    </div>
  );
}
function Perms({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return <div className="wpick">{PERMS.map(([k, t]) => <button key={k} className={`chip ${value.includes(k) ? 'up' : ''}`} onClick={() => onChange(value.includes(k) ? value.filter(x => x !== k) : [...value, k])}>{value.includes(k) && <Icon name="check" />}{t}</button>)}{!value.length && <span className="note" style={{ margin: 0 }}>بدون صلاحية إضافية: يرى مهامه وعهدته فقط</span>}</div>;
}
function People() {
  const [users, setUsers] = useState<U[]>([]);
  const [n, setN] = useState({ name: '', username: '', perms: [] as string[] });
  const [pass, setPass] = useState<string | null>(null);
  const load = useCallback(async () => setUsers((await api('/api/users')).users), []);
  const { busy, act, note } = useAct(load);
  useEffect(() => { act(load, '').catch(() => {}); /* eslint-disable-next-line */ }, [load]);
  const send = (b: object, done: string) => { setPass(null); return act(async () => { const r = await api('/api/users', b); if (r.password) setPass(r.password); }, done || 'تم'); };
  return (
    <>
      {note}
      {pass && <div className="banner"><Icon name="key" /><div>كلمة السر المؤقتة: <b dir="ltr" style={{ fontSize: 16 }}>{pass}</b><br />أعطها للموظف الآن، فلن تظهر مرة أخرى. سيُطلب منه تغييرها عند أول دخول.</div></div>}
      <div className="card wform wide">
        <h3><span className="bubble"><Icon name="users" /></span>موظف جديد</h3>
        <div className="wgrid"><Field label="الاسم"><input value={n.name} onChange={e => setN({ ...n, name: e.target.value })} /></Field><Field label="اسم المستخدم (إنجليزي)"><input dir="ltr" value={n.username} onChange={e => setN({ ...n, username: e.target.value })} /></Field></div>
        <Perms value={n.perms} onChange={perms => setN({ ...n, perms })} />
        <div className="wacts"><button className="btn" disabled={busy} onClick={async () => { if (await send({ action: 'create', ...n }, 'أُنشئ الحساب')) setN({ name: '', username: '', perms: [] }); }}><Icon name="check" />إنشاء الحساب</button></div>
      </div>
      <div className="list">{users.map(u => <Row key={`${u.id}${u.active}${u.must_change}`} u={u} busy={busy} send={send} />)}</div>
    </>
  );
}
export const Staff = () => <WorkGate>{me => canDo(me) ? <People /> : <Empty>هذا القسم للمدير فقط.</Empty>}</WorkGate>;
