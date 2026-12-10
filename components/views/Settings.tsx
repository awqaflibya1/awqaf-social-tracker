'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import type { SettingsResponse } from '@/lib/types';

// الإعدادات (للأدمن فقط): مفتاح الأدمن يبقى في هذه الجلسة فقط (sessionStorage).
const SKEY = 'awqafAdmin';

export function Settings() {
  const [admin, setAdmin] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [err, setErr] = useState('');
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const call = useCallback(async (key: string, method: 'GET' | 'POST', body?: unknown) => {
    const r = await fetch('/api/settings', { method, headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) { sessionStorage.removeItem(SKEY); setAdmin(null); setData(null); throw new Error('مفتاح الأدمن غير صحيح'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'حدث خطأ');
    return j as SettingsResponse;
  }, []);

  const open = useCallback(async (key: string) => {
    try { setData(await call(key, 'GET')); setAdmin(key); sessionStorage.setItem(SKEY, key); setErr(''); }
    catch (e) { setErr((e as Error).message); }
  }, [call]);

  useEffect(() => { const k = sessionStorage.getItem(SKEY); if (k) open(k); }, [open]);

  const send = async (k: string, v: string | null, done: string) => {
    if (!admin) return;
    setBusy(k);
    try { setData(await call(admin, 'POST', { values: { [k]: v } })); setValues(x => ({ ...x, [k]: '' })); setMsg({ [k]: done }); }
    catch (e) { alert((e as Error).message); }
    finally { setBusy(null); }
  };

  if (!admin || !data) {
    const go = () => { const k = input.trim(); setInput(''); if (k) open(k); };
    return (
      <div className="card" id="adminLogin">
        <h3 style={{ margin: 0 }}><span className="bubble gold"><Icon name="shield" /></span>دخول الأدمن</h3>
        <p className="note" style={{ margin: 0 }}>هذا القسم للأدمن فقط ويحتاج مفتاح الأدمن، وهو غير مفتاح الدخول إلى اللوحة. المفاتيح تُحفظ مشفّرة على الخادم ولا تظهر كاملة لأي أحد.</p>
        <div className="field"><Icon name="lock" /><input type="password" placeholder="مفتاح الأدمن" autoComplete="off" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} /></div>
        <button className="btn" onClick={go}><Icon name="login" />دخول</button>
        <p className="err">{err}</p>
      </div>
    );
  }

  const src: Record<string, string> = { settings: 'محفوظ في الإعدادات', env: 'من متغيرات البيئة' };
  return (
    <>
      {!data.canSave && <div className="banner"><Icon name="alert" /><div>{!data.storage ? 'الحفظ من هنا يحتاج تفعيل التخزين (Vercel Blob) أولاً. حالياً تُقرأ المفاتيح من متغيرات البيئة في Vercel فقط.' : 'المتغير SETTINGS_SECRET غير مضبوط، فلا يمكن تشفير المفاتيح.'}</div></div>}
      <div className="list">
        {data.fields.map(f => (
          <div className="item set" key={f.key}>
            <span className={`bubble ${f.source ? '' : 'gold'}`}><Icon name={f.source ? 'check' : 'key'} /></span>
            <div className="body">
              <div className="ttl"><b>{f.label}</b></div>
              <div className="meta">
                <span className={`chip ${f.source ? 'up' : ''}`}>{src[f.source || ''] || 'غير مضبوط'}</span>
                {f.preview && <span className="chip" dir="ltr">{f.preview}</span>}
              </div>
              <small className="hint">{f.hint}</small>
              <div className="row">
                <div className="field"><Icon name="key" /><input type="password" placeholder="أدخل قيمة جديدة" autoComplete="off" disabled={!data.canSave} value={values[f.key] || ''} onChange={e => setValues(x => ({ ...x, [f.key]: e.target.value }))} /></div>
                <button className="btn" disabled={!data.canSave || busy === f.key} onClick={() => { const v = (values[f.key] || '').trim(); if (v) send(f.key, v, 'تم الحفظ، وتم تشغيل الجمع. أعد تحميل اللوحة لترى الأثر.'); }}><Icon name="check" />{busy === f.key ? 'جارٍ الحفظ…' : 'حفظ'}</button>
                {f.source === 'settings' && <button className="btn ghost" disabled={busy === f.key} onClick={() => confirm('حذف هذا المفتاح من الإعدادات؟') && send(f.key, null, 'تم الحذف.')}><Icon name="alert" />حذف</button>}
              </div>
              {msg[f.key] && <div className="ok">{msg[f.key]}</div>}
            </div>
          </div>
        ))}
      </div>
      <button className="item" onClick={() => { sessionStorage.removeItem(SKEY); setAdmin(null); setData(null); }} style={{ border: 0, font: 'inherit', cursor: 'pointer', justifyContent: 'center', color: 'var(--down)' }}><Icon name="logout" />خروج الأدمن</button>
    </>
  );
}
