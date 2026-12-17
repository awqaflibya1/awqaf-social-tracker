'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { BrandLogo, type BrandInfo } from '../Brand';
import { AdminLogin, ADMIN_SKEY as SKEY } from '../Admin';
import type { SettingsResponse } from '@/lib/types';

// الإعدادات (للأدمن فقط).

// الهوية: اسم اللوحة وعنوان شاشة الدخول والشعار. تُحفظ في Blob وتظهر للجميع فوراً.
function BrandCard({ admin, storage, brand, onBrand }: { admin: string; storage: boolean; brand: BrandInfo; onBrand: (b: BrandInfo) => void }) {
  const [name, setName] = useState(brand.name);
  const [subtitle, setSubtitle] = useState(brand.subtitle);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { setName(brand.name); setSubtitle(brand.subtitle); }, [brand.name, brand.subtitle]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const pick = (f: File | undefined) => {
    setErr(''); setMsg('');
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setErr('اختر صورة PNG أو JPG أو WebP');
    if (f.size > 1024 * 1024) return setErr('حجم الصورة أكبر من 1 ميغابايت');
    setFile(f); setPreview(URL.createObjectURL(f));
  };
  const save = async (removeLogo = false) => {
    setBusy(true); setErr(''); setMsg('');
    const fd = new FormData();
    fd.set('name', name); fd.set('subtitle', subtitle);
    if (removeLogo) fd.set('removeLogo', '1'); else if (file) fd.set('logo', file);
    try {
      const r = await fetch('/api/branding', { method: 'POST', headers: { 'x-admin-key': admin }, body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'حدث خطأ');
      onBrand(j); setFile(null); setPreview(null);
      setMsg(removeLogo ? 'تم حذف الشعار.' : 'تم الحفظ، والتغيير ظاهر للجميع الآن.');
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const shown = preview ? { ...brand, logo: preview } : brand;
  return (
    <div className="item set">
      <span className="bubble purple"><Icon name="image" /></span>
      <div className="body">
        <div className="ttl"><b>هوية اللوحة</b></div>
        <small className="hint">الشعار يظهر في أعلى اللوحة وشاشة الدخول وأيقونة المتصفح. PNG أو JPG أو WebP، حتى 1 ميغابايت، ويُفضّل مربعاً بخلفية.</small>
        <div className="brandrow">
          <BrandLogo brand={shown} />
          <label className="btn ghost filebtn"><Icon name="image" />{brand.logo || preview ? 'تغيير الشعار' : 'رفع شعار'}
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!storage || busy} onChange={e => pick(e.target.files?.[0])} />
          </label>
          {brand.logo && !preview && <button className="btn ghost" disabled={busy} onClick={() => confirm('حذف الشعار والرجوع لشعار الهيئة الافتراضي؟') && save(true)}><Icon name="alert" />حذف الشعار</button>}
        </div>
        <div className="row"><div className="field"><Icon name="text" /><input placeholder="اسم اللوحة (أعلى الصفحة)" maxLength={40} value={name} disabled={!storage} onChange={e => setName(e.target.value)} /></div></div>
        <div className="row"><div className="field"><Icon name="text" /><input placeholder="عنوان شاشة الدخول" maxLength={60} value={subtitle} disabled={!storage} onChange={e => setSubtitle(e.target.value)} /></div></div>
        <div className="row"><button className="btn" disabled={!storage || busy} onClick={() => save()}><Icon name="check" />{busy ? 'جارٍ الحفظ…' : 'حفظ الهوية'}</button></div>
        {msg && <div className="ok">{msg}</div>}
        {err && <p className="err">{err}</p>}
      </div>
    </div>
  );
}

export function Settings({ brand, onBrand }: { brand: BrandInfo; onBrand: (b: BrandInfo) => void }) {
  const [admin, setAdmin] = useState<string | null>(null);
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
    try {
      const d: SettingsResponse = await call(admin, 'POST', { values: { [k]: v } });
      setData(d); setValues(x => ({ ...x, [k]: '' }));
      // توكن مستخدم فيسبوك: نعرض نتيجة جلب مفاتيح الصفحات.
      const pg = d.pages;
      setMsg({ [k]: pg ? ('error' in pg ? `تم الحفظ، لكن تعذّر جلب الصفحات: ${pg.error}` : `تم الحفظ وجلب مفاتيح دائمة لـ ${pg.count} صفحة. صارت متاحة في الجدولة والتعليقات.`) : done });
    }
    catch (e) { alert((e as Error).message); }
    finally { setBusy(null); }
  };

  if (!admin || !data) return <AdminLogin error={err} onSubmit={open} note="هذا القسم للأدمن فقط ويحتاج مفتاح الأدمن، وهو غير مفتاح الدخول إلى اللوحة. المفاتيح تُحفظ مشفّرة على الخادم ولا تظهر كاملة لأي أحد." />;

  const src: Record<string, string> = { settings: 'محفوظ في الإعدادات', env: 'من متغيرات البيئة' };
  return (
    <>
      {!data.canSave && <div className="banner"><Icon name="alert" /><div>{!data.storage ? 'الحفظ من هنا يحتاج تفعيل التخزين (Vercel Blob) أولاً. حالياً تُقرأ المفاتيح من متغيرات البيئة في Vercel فقط.' : 'المتغير SETTINGS_SECRET غير مضبوط، فلا يمكن تشفير المفاتيح.'}</div></div>}
      <div className="list">
        <BrandCard admin={admin} storage={data.storage} brand={brand} onBrand={onBrand} />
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
