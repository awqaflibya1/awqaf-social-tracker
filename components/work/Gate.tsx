'use client';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../Icon';

// بوابة أقسام العمل (المهام، المخزن، الموظفون): دخول الموظف باسمه وكلمة سره.
export type Me = { id: number; username: string; name: string; perms: string[]; must_change: boolean };
export const canDo = (me: Me, ...p: string[]) => me.perms.includes('admin') || p.some(x => me.perms.includes(x));

export async function api<T = any>(path: string, body?: object, headers: Record<string, string> = {}): Promise<T> {
  const r = await fetch(path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'حدث خطأ');
  return j as T;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="wf"><span>{label}</span>{children}</label>;
}

// نموذج بحقول نصية بسيطة، مع رسالة الخطأ وزر واحد.
function Form({ title, note, fields, button, onSubmit }: { title: string; note?: string; fields: [string, string, string?][]; button: string; onSubmit: (v: Record<string, string>) => Promise<void> }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className="card wform" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setErr('');
      try { await onSubmit(Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]))); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
    }}>
      <h3><span className="bubble gold"><Icon name="shield" /></span>{title}</h3>
      {note && <p className="note" style={{ margin: 0 }}>{note}</p>}
      {fields.map(([name, label, type]) => <Field key={name} label={label}><input name={name} type={type || 'text'} required dir={name === 'name' ? 'rtl' : 'ltr'} autoComplete={name === 'username' ? 'username' : type === 'password' ? (name === 'password' && fields.length === 2 ? 'current-password' : 'off') : 'off'} /></Field>)}
      <button className="btn" disabled={busy}><Icon name="login" />{button}</button>
      {err && <p className="err">{err}</p>}
    </form>
  );
}

export function WorkGate({ children }: { children: (me: Me) => ReactNode }) {
  const [s, setS] = useState<{ enabled: boolean; user: Me | null; setup?: boolean } | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(() => api('/api/session').then(x => { setS(x); setErr(''); }, e => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  const post = (extra: object, h?: Record<string, string>) => api('/api/session', extra, h).then(load);

  if (err) return <p className="err">{err}</p>;
  if (!s) return <p className="empty">جارٍ التحميل…</p>;
  if (!s.enabled) return <div className="banner"><Icon name="alert" /><div>هذا القسم يحتاج قاعدة بيانات. أضف المتغير <b dir="ltr">DATABASE_URL</b> إلى إعدادات الخادم. الخطوات في README، قسم «المهام والمخزن».</div></div>;
  if (s.setup) return <Form title="إنشاء حساب المدير الأول" note="مرة واحدة فقط. بعدها ينشئ المدير حسابات بقية الموظفين." button="إنشاء الحساب"
    fields={[['name', 'الاسم'], ['username', 'اسم المستخدم (إنجليزي)'], ['password', 'كلمة السر (8 أحرف أو أكثر)', 'password'], ['admin', 'مفتاح الأدمن الحالي', 'password']]}
    onSubmit={({ admin, ...v }) => post({ action: 'setup', ...v }, { 'x-admin-key': admin })} />;
  if (!s.user) return <Form title="دخول الموظف" note="كل موظف يدخل باسمه، حتى تُسجل كل عملية باسم صاحبها." button="دخول"
    fields={[['username', 'اسم المستخدم'], ['password', 'كلمة السر', 'password']]} onSubmit={v => post({ action: 'login', ...v })} />;
  if (s.user.must_change) return <Form title={`أهلاً ${s.user.name}`} note="كلمة السر التي معك مؤقتة. اختر كلمة سر خاصة بك." button="حفظ"
    fields={[['old', 'كلمة السر المؤقتة', 'password'], ['password', 'كلمة السر الجديدة (8 أحرف أو أكثر)', 'password']]} onSubmit={v => post({ action: 'password', ...v })} />;
  return (
    <>
      <div className="wme"><Icon name="user" /><b>{s.user.name}</b><button className="chip" onClick={() => post({ action: 'logout' })}><Icon name="logout" />خروج</button></div>
      {children(s.user)}
    </>
  );
}

// تشغيل عملية: يمنع الضغط المزدوج، ويعرض الخطأ أو رسالة النجاح.
export function useAct(reload: () => Promise<unknown> | void) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const act = async (fn: () => Promise<unknown>, done = 'تم') => {
    setBusy(true); setMsg(null);
    try { const r = await fn() as { warnings?: string[] } | undefined; setMsg({ ok: true, text: [done, r?.warnings?.length ? `تنبيه: ${r.warnings.join('، ')}` : ''].filter(Boolean).join('. ') }); await reload(); return true; }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; }
    finally { setBusy(false); }
  };
  return { busy, act, note: msg?.text && <div className={`wmsg ${msg.ok ? 'good' : 'bad'}`} role="status"><Icon name={msg.ok ? 'check' : 'alert'} />{msg.text}</div> };
}
export const dayText = (d?: string | null) => d ? new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString('ar-LY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Tripoli' }) : '';
