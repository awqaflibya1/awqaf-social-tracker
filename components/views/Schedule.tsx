'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { upload } from '@vercel/blob/client';
import { bigUpload } from '@/lib/big-upload';
import { Icon } from '../Icon';
import { AdminLogin, ADMIN_SKEY } from '../Admin';
import { PagePick } from '../PagePick';
import { YtPlaylistPick } from '../YtPlaylistPick';
import { Empty, SecTitle } from '../ui';
import { dateTime, fmt } from '@/lib/format';
import type { SchedMedia, SchedPlatform, ScheduledPost, ScheduleResponse } from '@/lib/types';

// جدولة المنشورات: كتابة المنشور، اختيار المنصات والوقت (بتوقيت ليبيا)، وإرفاق صورة أو فيديو.
// النشر الفعلي يتم على الخادم (lib/schedule.ts) في دورة كل بضع دقائق.
const PL: { k: SchedPlatform; label: string; icon: string; cls: string }[] = [
  { k: 'telegram', label: 'تليجرام', icon: 'telegram', cls: 'tg' },
  { k: 'facebook', label: 'فيسبوك', icon: 'facebook', cls: 'fb' },
  { k: 'youtube', label: 'يوتيوب', icon: 'youtube', cls: 'yt' },
  { k: 'instagram', label: 'إنستغرام', icon: 'instagram', cls: 'ig' },
  { k: 'x', label: 'X', icon: 'x', cls: 'x' },
];
const STATUS: Record<ScheduledPost['status'], [string, string, string]> = {
  draft: ['مسودة من البوت', 'telegram', 'tg'], scheduled: ['مجدول', 'clock', 'blue'], sending: ['جارٍ النشر', 'refresh', 'gold'],
  done: ['نُشر', 'check', ''], partial: ['نُشر جزئياً', 'alert', 'orange'], failed: ['فشل', 'alert', 'red'],
};
// ليبيا على UTC+2 طوال السنة (بدون توقيت صيفي).
const LY = 2 * 3600_000;
const toLocal = (t: number) => new Date(t + LY).toISOString().slice(0, 16);
const fromLocal = (v: string) => new Date(`${v}:00+02:00`).toISOString();
const size = (b: number) => b > 1048576 ? `${(b / 1048576).toFixed(1)} م.ب` : `${Math.ceil(b / 1024)} ك.ب`;

function Composer({ admin, data, onDone }: { admin: string; data: ScheduleResponse; onDone: (d: ScheduleResponse) => void }) {
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [fbReel, setFbReel] = useState(true);
  const [plats, setPlats] = useState<SchedPlatform[]>(['telegram']);
  const [fbSel, setFbSel] = useState<string[]>(() => data.fbMain ? [data.fbMain] : []);
  const [tgSel, setTgSel] = useState<string[]>(() => data.tgChannels.map(c => c.id));
  const [ytSel, setYtSel] = useState<string[]>([]);
  const [when, setWhen] = useState(() => toLocal(Date.now() + 3600_000));
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const toggle = (k: SchedPlatform) => setPlats(p => p.includes(k) ? p.filter(x => x !== k) : [...p, k]);
  const pick = (f?: File) => {
    setErr(''); setMsg('');
    if (!f) return;
    if (!/^(image\/(jpeg|png|webp)|video\/(mp4|quicktime))$/.test(f.type)) return setErr('اختر صورة (JPG أو PNG أو WebP) أو فيديو MP4');
    if (f.size > 10 * 1073741824) return setErr('الملف أكبر من 10 غيغابايت (حد فيسبوك للفيديو)');
    setFile(f); setPreview(URL.createObjectURL(f));
  };
  const clearFile = () => { setFile(null); setPreview(null); };

  const warnings = useMemo(() => {
    const w: string[] = [];
    if (plats.includes('x') && text.length > 280) w.push(`نص X يتجاوز 280 حرفاً (${fmt(text.length)})`);
    if (plats.includes('instagram') && !file) w.push('إنستغرام يحتاج صورة أو فيديو');
    if (plats.includes('instagram') && file?.type.startsWith('image/') && file.type !== 'image/jpeg') w.push('إنستغرام يقبل الصور بصيغة JPG فقط');
    if (plats.includes('x') && file?.type.startsWith('video/')) w.push('رفع الفيديو على X غير مدعوم بعد');
    if (plats.includes('youtube') && !file?.type.startsWith('video/')) w.push('يوتيوب يحتاج فيديو مرفقاً');
    if (plats.includes('youtube') && !title.trim()) w.push('اكتب عنوان الفيديو ليوتيوب');
    if (plats.includes('telegram') && file && file.size > 50 * 1048576 && !data.bridge) w.push('الملف أكبر من 50 ميغابايت: تليجرام لا يقبله من البوت، ألغِ اختيار تليجرام أو صغّر الفيديو');
    if (plats.includes('instagram') && file?.type.startsWith('video/') && file.size > 300 * 1048576) w.push('إنستغرام يقبل من الـAPI فيديو حتى 300 ميغابايت تقريباً، وقد يرفض هذا الملف');
    if (plats.includes('facebook') && fbReel && file?.type.startsWith('video/') && file.size > 1073741824) w.push('ريلز فيسبوك للفيديوهات القصيرة، والملف أكبر من 1 غيغابايت: اختر «فيديو عادي»');
    if (file && file.size > 1073741824) w.push(`ملف كبير (${(file.size / 1073741824).toFixed(1)} غيغابايت): الرفع يأخذ وقتاً، ويوتيوب يكمل الرفع على دفعات. خطة Vercel المجانية تسمح بنقل 10 غيغابايت شهرياً من التخزين`);
    if (plats.includes('telegram') && file && text.length > 1024) w.push('النص أطول من 1024 حرفاً: سيُنشر في تليجرام كرسالة منفصلة بعد الملف');
    return w;
  }, [plats, text, title, file, fbReel, data.bridge]);

  const submit = async (now: boolean) => {
    setErr(''); setMsg('');
    if (!plats.length) return setErr('اختر منصة واحدة على الأقل');
    if (!text.trim() && !file) return setErr('اكتب نصاً أو أرفق ملفاً');
    if (plats.includes('youtube') && !title.trim()) return setErr('اكتب عنوان الفيديو ليوتيوب');
    if (plats.includes('facebook') && data.fbPages.length > 1 && !fbSel.length) return setErr('اختر صفحة فيسبوك واحدة على الأقل');
    if (plats.includes('telegram') && data.tgChannels.length > 0 && !tgSel.length) return setErr('اختر قناة تليجرام واحدة على الأقل');
    if (!now && Date.parse(fromLocal(when)) < Date.now() - 60_000) return setErr('الوقت المختار مضى');
    if (now && !confirm(plats.includes('facebook') && fbSel.length > 1 ? `نشر هذا الموضوع الآن على المنصات المختارة و${fbSel.length} صفحات فيسبوك؟` : 'نشر هذا الموضوع الآن على المنصات المختارة؟')) return;
    setBusy(true);
    try {
      let media: SchedMedia | undefined;
      if (file) {
        setProgress(0);
        const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = `schedule/media/${Date.now()}.${ext}`;
        const b = file.size > 100 * 1048576
          ? await bigUpload(path, file, { admin, handleUploadUrl: '/api/schedule/upload', onProgress: setProgress })
          : await upload(path, file, {
            access: 'private', handleUploadUrl: '/api/schedule/upload', clientPayload: admin, contentType: file.type,
            multipart: file.size > 8 * 1048576, onUploadProgress: e => setProgress(Math.round(e.percentage)),
          });
        media = { pathname: b.pathname, kind: file.type.startsWith('video/') ? 'video' : 'photo', contentType: file.type, name: file.name, size: file.size };
      }
      const r = await fetch('/api/schedule', {
        method: 'POST', headers: { 'x-admin-key': admin, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'create', text, title, platforms: plats, media, fbPages: plats.includes('facebook') ? fbSel : undefined, tgChats: plats.includes('telegram') ? tgSel : undefined, ytPlaylists: plats.includes('youtube') ? ytSel : undefined, fbReel, at: now ? null : fromLocal(when) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'حدث خطأ');
      onDone(j); setText(''); setTitle(''); setYtSel([]); clearFile();
      setMsg(now ? 'تم إرسال المنشور. تابع النتيجة في القائمة بالأسفل.' : `تمت الجدولة: ${dateTime(fromLocal(when))}`);
    } catch (e) { setErr((e as Error).message === 'unauthorized' ? 'مفتاح الأدمن غير صحيح' : (e as Error).message); }
    finally { setBusy(false); setProgress(null); }
  };

  return (
    <div className="card compose">
      <h3><span className="bubble"><Icon name="pen" /></span>موضوع جديد</h3>
      {plats.includes('youtube') && <>
        <div className="field"><Icon name="youtube" /><input placeholder="عنوان الفيديو على يوتيوب (مطلوب)" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></div>
        <div className="counter">{fmt(title.length)} / 100</div>
      </>}
      <textarea placeholder={plats.includes('youtube') ? 'نص المنشور (يصير وصف الفيديو في يوتيوب)…' : 'اكتب نص المنشور هنا…'} value={text} maxLength={4096} rows={6} onChange={e => setText(e.target.value)} />
      <div className="counter">{fmt(text.length)} حرف</div>

      <div className="lbl2">المنصات</div>
      <div className="plats">
        {PL.map(p => {
          const miss = data.missing[p.k];
          return (
            <button key={p.k} type="button" className={`plat-t ${plats.includes(p.k) ? 'on' : ''}`} onClick={() => toggle(p.k)}>
              <span className={`bubble ${p.cls}`}><Icon name={p.icon} /></span>
              <span><b>{p.label}</b><small className={miss ? 'warn' : 'okc'}>{miss ? 'غير مربوط بعد' : 'جاهز للنشر'}</small></span>
              <span className="tick"><Icon name="check" /></span>
            </button>
          );
        })}
      </div>

      {plats.includes('telegram') && data.tgChannels.length > 1 && <PagePick label="قنوات تليجرام للنشر" icon="telegram" noun="قناة" all="كل القنوات" pages={data.tgChannels.map(c => ({ id: c.id, name: c.title }))} sel={tgSel} setSel={setTgSel} />}
      {plats.includes('facebook') && data.fbPages.length > 1 && <PagePick label="صفحات فيسبوك للنشر" pages={data.fbPages} main={data.fbMain} sel={fbSel} setSel={setFbSel} />}
      {plats.includes('youtube') && <YtPlaylistPick admin={admin} sel={ytSel} setSel={setYtSel} ready={!data.missing.youtube} />}

      <div className="lbl2">صورة أو فيديو (اختياري)</div>
      {file ? (
        <div className="media-row">
          {file.type.startsWith('video/') ? <video src={preview!} muted /> : <img src={preview!} alt="" />}
          <div className="body"><b>{file.name}</b><small>{size(file.size)}</small>
            {progress != null && <div className="track"><div className="fill" style={{ width: `${progress}%` }} /></div>}
          </div>
          <button className="btn ghost" type="button" disabled={busy} onClick={clearFile}><Icon name="trash" /></button>
        </div>
      ) : (
        <label className="btn filebtn"><Icon name="upload" />إرفاق ملف
          <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" onChange={e => pick(e.target.files?.[0])} />
        </label>
      )}

      {plats.includes('facebook') && file?.type.startsWith('video/') && <>
        <div className="lbl2">الفيديو على فيسبوك</div>
        <div className="seg">
          <button type="button" className={fbReel ? 'on' : ''} onClick={() => setFbReel(true)}><Icon name="short" />ريلز</button>
          <button type="button" className={!fbReel ? 'on' : ''} onClick={() => setFbReel(false)}><Icon name="video" />فيديو عادي</button>
        </div>
        <p className="note" style={{ margin: 0 }}>{fbReel ? 'ريلز: فيديو عمودي (9:16) من 3 إلى 90 ثانية. في إنستغرام يُنشر الفيديو ريلز دائماً.' : 'فيديو عادي على الصفحة، بأي طول واتجاه.'}</p>
      </>}

      <div className="lbl2">موعد النشر (بتوقيت ليبيا)</div>
      <div className="field"><Icon name="calendar" /><input type="datetime-local" value={when} min={toLocal(Date.now())} onChange={e => setWhen(e.target.value)} dir="ltr" /></div>

      {warnings.length > 0 && <div className="banner"><Icon name="alert" /><div>{warnings.map(w => <div key={w}>{w}</div>)}</div></div>}
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => submit(false)}><Icon name="clock" />{busy ? 'جارٍ الحفظ…' : 'جدولة'}</button>
        <button className="btn sec" disabled={busy} onClick={() => submit(true)}><Icon name="send" />نشر الآن</button>
      </div>
      {msg && <div className="ok">{msg}</div>}
      {err && <p className="err">{err}</p>}
      <p className="note">المنشور ينطلق خلال دقائق من الموعد المحدد (الفحص كل 15 دقيقة تقريباً، وكل دقيقة لما تكون هذه الصفحة مفتوحة).</p>
    </div>
  );
}

// مسودة وصلت من بوت تليجرام: الفيديو محفوظ على خادم البوت، ويُختار هنا النص والمنصات والوقت.
function DraftItem({ p, admin, data, onDone, act }: { p: ScheduledPost; admin: string; data: ScheduleResponse; onDone: (d: ScheduleResponse) => void; act: (action: string, id: string, ask?: string) => void }) {
  const [text, setText] = useState(p.text);
  const [title, setTitle] = useState(p.title || '');
  const [plats, setPlats] = useState<SchedPlatform[]>([]);
  const [fbSel, setFbSel] = useState<string[]>(() => data.fbMain ? [data.fbMain] : []);
  const [tgSel, setTgSel] = useState<string[]>(() => data.tgChannels.map(c => c.id));
  const [ytSel, setYtSel] = useState<string[]>([]);
  const [fbReel, setFbReel] = useState(false);
  const [when, setWhen] = useState(() => toLocal(Date.now() + 3600_000));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toggle = (k: SchedPlatform) => setPlats(x => x.includes(k) ? x.filter(y => y !== k) : [...x, k]);
  const go = async (now: boolean) => {
    setErr('');
    if (!plats.length) return setErr('اختر منصة واحدة على الأقل');
    if (now && !confirm('نشر هذا الفيديو الآن على المنصات المختارة؟')) return;
    setBusy(true);
    try {
      const r = await fetch('/api/schedule', {
        method: 'POST', headers: { 'x-admin-key': admin, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'draft', id: p.id, text, title, platforms: plats, fbPages: plats.includes('facebook') ? fbSel : undefined, tgChats: plats.includes('telegram') ? tgSel : undefined, ytPlaylists: plats.includes('youtube') ? ytSel : undefined, fbReel, at: now ? null : fromLocal(when) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'حدث خطأ');
      onDone(j);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="card compose">
      <h3><span className="bubble tg"><Icon name="telegram" /></span>فيديو من البوت{p.from ? ` — ${p.from}` : ''}</h3>
      <div className="meta">
        <span className="chip"><Icon name="video" />{p.media?.name}</span>
        <span className="chip">{size(p.media?.size || 0)}</span>
        <span className="chip"><Icon name="calendar" />{dateTime(p.createdAt)}</span>
      </div>
      {plats.includes('youtube') && <div className="field"><Icon name="youtube" /><input placeholder="عنوان الفيديو على يوتيوب (مطلوب)" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></div>}
      <textarea placeholder="نص المنشور…" value={text} maxLength={4096} rows={3} onChange={e => setText(e.target.value)} />
      <div className="plats">
        {PL.filter(x => x.k !== 'x').map(x => (
          <button key={x.k} type="button" className={`plat-t ${plats.includes(x.k) ? 'on' : ''}`} onClick={() => toggle(x.k)}>
            <span className={`bubble ${x.cls}`}><Icon name={x.icon} /></span>
            <span><b>{x.label}</b><small className={data.missing[x.k] ? 'warn' : 'okc'}>{data.missing[x.k] ? 'غير مربوط بعد' : 'جاهز للنشر'}</small></span>
            <span className="tick"><Icon name="check" /></span>
          </button>
        ))}
      </div>
      {plats.includes('telegram') && data.tgChannels.length > 1 && <PagePick label="قنوات تليجرام للنشر" icon="telegram" noun="قناة" all="كل القنوات" pages={data.tgChannels.map(c => ({ id: c.id, name: c.title }))} sel={tgSel} setSel={setTgSel} />}
      {plats.includes('facebook') && data.fbPages.length > 1 && <PagePick label="صفحات فيسبوك للنشر" pages={data.fbPages} main={data.fbMain} sel={fbSel} setSel={setFbSel} />}
      {plats.includes('youtube') && <YtPlaylistPick admin={admin} sel={ytSel} setSel={setYtSel} ready={!data.missing.youtube} />}
      {plats.includes('facebook') && <div className="seg">
        <button type="button" className={fbReel ? 'on' : ''} onClick={() => setFbReel(true)}><Icon name="short" />ريلز</button>
        <button type="button" className={!fbReel ? 'on' : ''} onClick={() => setFbReel(false)}><Icon name="video" />فيديو عادي</button>
      </div>}
      <div className="field"><Icon name="calendar" /><input type="datetime-local" value={when} min={toLocal(Date.now())} onChange={e => setWhen(e.target.value)} dir="ltr" /></div>
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => go(false)}><Icon name="clock" />{busy ? 'جارٍ الحفظ…' : 'جدولة'}</button>
        <button className="btn sec" disabled={busy} onClick={() => go(true)}><Icon name="send" />نشر الآن</button>
        <button className="btn ghost" disabled={busy} onClick={() => act('delete', p.id, 'حذف هذا الفيديو من المسودات ومن خادم البوت؟')}><Icon name="trash" /></button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  );
}

function PostItem({ p, act }: { p: ScheduledPost; act: (action: string, id: string, ask?: string) => void }) {
  const [label, icon, cls] = STATUS[p.status];
  return (
    <div className="item sched">
      <span className={`bubble ${cls}`}><Icon name={icon} /></span>
      <div className="body">
        <div className="ttl">{p.title && <b>{p.title}<br /></b>}{p.text || (p.media ? p.media.name : '')}</div>
        <div className="meta">
          <span className="chip"><Icon name="calendar" />{dateTime(p.doneAt || p.at)}</span>
          <span className={`chip ${p.status === 'done' ? 'up' : p.status === 'failed' ? 'down' : ''}`}>{label}</span>
          {p.media && <span className="chip"><Icon name={p.media.kind === 'video' ? 'video' : 'image'} />{p.media.kind === 'video' ? 'فيديو' : 'صورة'}</span>}
          {p.platforms.includes('youtube') && !!p.ytPlaylists?.length && <span className="chip"><Icon name="list" />{p.ytPlaylists.length > 1 ? `${fmt(p.ytPlaylists.length)} قوائم تشغيل` : 'قائمة تشغيل'}</span>}
        </div>
        <div className="meta">
          {p.platforms.map(k => {
            const r = p.results[k], pl = PL.find(x => x.k === k)!;
            const c = r?.ok ? 'up' : r?.error ? 'down' : '';
            const many = k === 'facebook' ? p.fbPages : k === 'telegram' ? p.tgChats : undefined;
            const np = (many?.length || 0) > 1 ? many!.length : 0;
            const okp = np ? many!.filter(id => r?.pages?.[id]?.ok).length : 0;
            const inner = <><Icon name={pl.icon} />{pl.label}{np ? ` ${okp}/${np}` : ''}{r?.ok ? ' ✓' : ''}</>;
            return r?.url
              ? <a key={k} className={`chip ${c}`} href={r.url} target="_blank" rel="noreferrer">{inner}<Icon name="ext" /></a>
              : <span key={k} className={`chip ${c}`} title={r?.error}>{inner}</span>;
          })}
        </div>
        {p.platforms.map(k => p.results[k]?.error && !p.results[k]?.ok
          ? <small key={k} className="err">{PL.find(x => x.k === k)!.label}: {p.results[k]!.error}</small> : null)}
        {p.platforms.map(k => p.results[k]?.ok && p.results[k]?.warn
          ? <small key={`w${k}`} className="note warn">{PL.find(x => x.k === k)!.label}: {p.results[k]!.warn}</small> : null)}
      </div>
      <div className="acts">
        {(p.status === 'partial' || p.status === 'failed') && <button className="iconbtn" title="إعادة المحاولة" onClick={() => act('retry', p.id)}><Icon name="refresh" /></button>}
        {p.status !== 'sending' && <button className="iconbtn del" title="حذف" onClick={() => act('delete', p.id, p.status === 'scheduled' ? 'إلغاء هذا المنشور المجدول؟' : 'حذف من السجل؟ (لا يحذفه من المنصات)')}><Icon name="trash" /></button>}
      </div>
    </div>
  );
}

export function Schedule() {
  const [admin, setAdmin] = useState<string | null>(null);
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [err, setErr] = useState('');
  const [tg, setTg] = useState<{ ok: boolean; message: string } | null>(null);
  const [tgAdd, setTgAdd] = useState('');

  const call = useCallback(async (key: string, body?: object) => {
    const r = await fetch('/api/schedule', { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    if (r.status === 401) { sessionStorage.removeItem(ADMIN_SKEY); setAdmin(null); setData(null); throw new Error('مفتاح الأدمن غير صحيح'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'حدث خطأ');
    return j;
  }, []);
  const open = useCallback(async (key: string) => {
    try { setData(await call(key)); setAdmin(key); sessionStorage.setItem(ADMIN_SKEY, key); setErr(''); }
    catch (e) { setErr((e as Error).message); }
  }, [call]);
  useEffect(() => { const k = sessionStorage.getItem(ADMIN_SKEY); if (k) open(k); }, [open]);

  // وهي مفتوحة: تشغيل دورة النشر كل دقيقة ثم تحديث القائمة.
  useEffect(() => {
    if (!admin) return;
    const t = setInterval(async () => {
      if (document.hidden) return;
      await fetch('/api/schedule/run', { cache: 'no-store' }).catch(() => {});
      call(admin).then(setData).catch(() => {});
    }, 60_000);
    return () => clearInterval(t);
  }, [admin, call]);

  if (!admin || !data) return <AdminLogin error={err} onSubmit={open} note="الجدولة تنشر باسم الهيئة، لذلك تحتاج مفتاح الأدمن." />;

  const act = async (action: string, id: string, ask?: string) => {
    if (ask && !confirm(ask)) return;
    try { setData(await call(admin, { action, id })); } catch (e) { alert((e as Error).message); }
  };
  const upcoming = data.posts.filter(p => p.status === 'scheduled' || p.status === 'sending').sort((a, b) => a.at.localeCompare(b.at));
  const drafts = data.posts.filter(p => p.status === 'draft').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const past = data.posts.filter(p => !upcoming.includes(p) && p.status !== 'draft').sort((a, b) => (b.doneAt || b.at).localeCompare(a.doneAt || a.at));

  return (
    <>
      {!data.storage && <div className="banner"><Icon name="alert" /><div>الجدولة تحتاج تفعيل التخزين (Vercel Blob).</div></div>}
      <div className="sched-grid">
        <Composer admin={admin} data={data} onDone={setData} />
        <div className="card">
          <h3><span className="bubble tg"><Icon name="telegram" /></span>ربط تليجرام</h3>
          <ol className="steps">
            <li>افتح <b dir="ltr">@BotFather</b> في تليجرام واكتب <b dir="ltr">/newbot</b>، وانسخ المفتاح (Token).</li>
            <li>أضف البوت إلى قناة الهيئة كمشرف (Admin) بصلاحية «نشر الرسائل».</li>
            <li>الصق المفتاح في الإعدادات ← «مفتاح بوت تليجرام».</li>
          </ol>
          <p className="note">{data.bridge
            ? <>خادم البوت مربوط: الملفات حتى 2 جيجا. أي فيديو يُرسل للبوت في المجموعة يظهر هنا كمسودة، أو يُنشر من أزرار البوت مباشرة.{data.group ? ' البوت يرسل للمجموعة نتيجة كل منشور وملخصاً يومياً.' : ' أضف رقم المجموعة في الإعدادات ليرسل لها الإشعارات.'}</>
            : <>بدون خادم البوت: حد الملفات 50 ميغابايت. لاستقبال فيديوهات حتى 2 جيجا من مجموعة تليجرام شغّل مجلد bot/ على خادم (انظر README «بوت تليجرام»).</>}</p>
          <button className="btn sec" onClick={async () => { setTg(null); try { setTg(await call(admin, { action: 'check-telegram' })); } catch (e) { setTg({ ok: false, message: (e as Error).message }); } }}><Icon name="shield" />فحص الاتصال</button>
          {tg && (tg.ok ? <div className="ok">{tg.message}</div> : <p className="err">{tg.message}</p>)}
          <div className="lbl2">القنوات التي ينشر فيها البوت ({fmt(data.tgChannels.length)})</div>
          <p className="note" style={{ margin: 0 }}>أي قناة تضيف فيها البوت مشرفاً تظهر هنا تلقائياً عند فتح هذا القسم. لو أضفته قبل أكثر من يوم، اكتب معرّفها هنا.</p>
          {data.tgChannels.length > 0 && <div className="fb-picked">{data.tgChannels.map(c => (
            <span key={c.id} className="chip fbp"><Icon name="telegram" />{c.title}{c.username ? ` (@${c.username})` : ''}
              <button type="button" title="إزالة من القائمة" onClick={() => act('tg-remove', c.id, `إزالة «${c.title}» من قنوات النشر؟`)}>×</button></span>
          ))}</div>}
          <form className="row" onSubmit={async e => { e.preventDefault(); const h = tgAdd.trim(); if (!h) return; try { setData(await call(admin, { action: 'tg-add', handle: h })); setTgAdd(''); } catch (er) { alert((er as Error).message); } }}>
            <div className="field" style={{ flex: 1 }}><Icon name="telegram" /><input placeholder="@channel أو رقم القناة -100…" value={tgAdd} onChange={e => setTgAdd(e.target.value)} dir="ltr" /></div>
            <button className="btn sec" type="submit"><Icon name="check" />إضافة</button>
          </form>
          <p className="note"><b>فيسبوك:</b> يحتاج رقم الصفحة ومفتاحها (Page Access Token) في الإعدادات بصلاحية pages_manage_posts. يقبل نصاً وحده، أو مع صورة، أو فيديو (ريلز أو فيديو عادي).<br /><b>إنستغرام:</b> يحتاج مفتاح صفحة فيسبوك المربوطة بالحساب وصلاحية instagram_content_publish، وكل منشور لازم فيه صورة JPG أو فيديو.<br /><b>X:</b> يحتاج اشتراك X API مدفوع ومفاتيحه الأربعة في الإعدادات.<br /><b>يوتيوب:</b> يستخدم ربط القناة من قسم يوتيوب. يحتاج فيديو وعنواناً، والنص يصير الوصف. يمكن اختيار قوائم تشغيل من القناة (أو إنشاء قائمة جديدة) ليُضاف إليها الفيديو بعد رفعه. الحد 100 فيديو يومياً.</p>
        </div>
      </div>

      {drafts.length > 0 && <>
        <SecTitle icon="telegram">فيديوهات من بوت تليجرام ({fmt(drafts.length)})</SecTitle>
        <div className="sched-grid">{drafts.map(p => <DraftItem key={p.id} p={p} admin={admin} data={data} onDone={setData} act={act} />)}</div>
      </>}
      <SecTitle icon="clock">القادمة ({fmt(upcoming.length)})</SecTitle>
      <div className="list">{upcoming.length ? upcoming.map(p => <PostItem key={p.id} p={p} act={act} />) : <Empty>لا توجد منشورات مجدولة.</Empty>}</div>
      <SecTitle icon="check">السجل</SecTitle>
      <div className="list">{past.length ? past.map(p => <PostItem key={p.id} p={p} act={act} />) : <Empty>لم يُنشر شيء من اللوحة بعد.</Empty>}</div>
    </>
  );
}
