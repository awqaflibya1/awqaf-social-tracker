'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { AdminLogin, ADMIN_SKEY } from '../Admin';
import { dateTime } from '@/lib/format';
import type { LivePlatform, LiveResponse } from '@/lib/types';

// البث المباشر: زر واحد ينشئ البث في يوتيوب وفيسبوك، ثم OBS يرسل الصورة للمنصتين
// (يوتيوب من إعداد البث الأساسي بمفتاح ثابت، وفيسبوك من إضافة Multiple RTMP Outputs بمفتاح يتغير كل بث).
type P = 'youtube' | 'facebook';
const PL: { k: P; label: string; cls: string }[] = [
  { k: 'youtube', label: 'يوتيوب', cls: 'yt' },
  { k: 'facebook', label: 'فيسبوك', cls: 'fb' },
];
// حالة البث في كل منصة → [النص، اللون].
const STATE: Record<string, [string, string]> = {
  created: ['بانتظار OBS', 'gold'], ready: ['بانتظار OBS', 'gold'], testing: ['يجهّز', 'gold'], liveStarting: ['يبدأ الآن', 'gold'],
  live: ['على الهواء', 'red'], complete: ['انتهى', ''], revoked: ['أُلغي', ''],
  UNPUBLISHED: ['بانتظار OBS', 'gold'], LIVE: ['على الهواء', 'red'], LIVE_STOPPED: ['توقف', ''], VOD: ['انتهى', ''], PROCESSING: ['يعالَج', ''],
};

function Copy({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useState(!secret);
  const [done, setDone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { prompt('انسخ:', value); } };
  return (
    <div className="live-copy">
      <small>{label}</small>
      <div className="field">
        <input dir="ltr" readOnly value={shown ? value : '•'.repeat(Math.min(24, value.length))} onFocus={e => shown && e.target.select()} />
        {secret && <button className="iconbtn sm" title={shown ? 'إخفاء' : 'إظهار'} onClick={() => setShown(!shown)}><Icon name={shown ? 'lock' : 'eye'} /></button>}
        <button className="iconbtn sm" title="نسخ" onClick={copy}><Icon name={done ? 'check' : 'copy'} /></button>
      </div>
    </div>
  );
}

function PlatState({ p, d }: { p: (typeof PL)[number]; d: LivePlatform }) {
  const [t, c] = d.state ? STATE[d.state] || [d.state, ''] : ['…', ''];
  return (
    <div className="live-plat">
      <div className="h">
        <span className={`bubble ${p.cls}`}><Icon name={p.k} /></span><b>{p.label}</b>
        {d.error ? <span className="chip down"><Icon name="alert" />لم يُنشأ</span> : <span className={`chip live-${c}`}>{c === 'red' && <i className="dot" />}{t}</span>}
        {d.url && <a className="chip" href={d.url} target="_blank" rel="noreferrer"><Icon name="ext" />فتح</a>}
      </div>
      {d.error && <p className="err">{d.error}</p>}
      {p.k === 'facebook' && d.key && <>
        <p className="note" style={{ margin: 0 }}>انسخ هذا المفتاح إلى هدف فيسبوك في إضافة Multiple RTMP، ثم اضغط Start Streaming في OBS.</p>
        <Copy label="Server (فيسبوك)" value={d.server || ''} />
        <Copy label="Stream Key (فيسبوك، لهذا البث فقط)" value={d.key} secret />
      </>}
    </div>
  );
}

export function Live() {
  const [admin, setAdmin] = useState<string | null>(null);
  const [data, setData] = useState<LiveResponse | null>(null);
  const [err, setErr] = useState('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [privacy, setPrivacy] = useState('public');
  const [plats, setPlats] = useState<P[]>(['youtube', 'facebook']);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState('');

  const call = useCallback(async (key: string, body?: object) => {
    const r = await fetch('/api/live', { method: body ? 'POST' : 'GET', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    if (r.status === 401) { sessionStorage.removeItem(ADMIN_SKEY); setAdmin(null); setData(null); throw new Error('مفتاح الأدمن غير صحيح'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'حدث خطأ');
    return j as LiveResponse;
  }, []);
  const open = useCallback(async (key: string) => {
    try { setData(await call(key)); setAdmin(key); sessionStorage.setItem(ADMIN_SKEY, key); setErr(''); }
    catch (e) { setErr((e as Error).message); }
  }, [call]);
  useEffect(() => { const k = sessionStorage.getItem(ADMIN_SKEY); if (k) open(k); }, [open]);

  // أثناء البث: تحديث الحالة كل 10 ثوانٍ.
  const live = !!data?.current;
  useEffect(() => {
    if (!admin || !live) return;
    const t = setInterval(() => { if (!document.hidden) call(admin).then(setData).catch(() => {}); }, 10_000);
    return () => clearInterval(t);
  }, [admin, live, call]);

  if (!admin || !data) return <AdminLogin error={err} onSubmit={open} note="البث يظهر باسم الهيئة ويعرض مفاتيح البث، لذلك يحتاج مفتاح الأدمن." />;

  const run = async (body: object, ask?: string) => {
    if (ask && !confirm(ask)) return;
    setBusy(true); setFormErr('');
    try {
      const d = await call(admin, body);
      setData(d);
      if (d.warning) alert(d.warning);
      return d;
    } catch (e) { setFormErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const toggle = (k: P) => setPlats(p => p.includes(k) ? p.filter(x => x !== k) : [...p, k]);
  const start = async () => {
    if (!title.trim()) return setFormErr('اكتب عنوان البث');
    if (!plats.length) return setFormErr('اختر منصة واحدة على الأقل');
    const d = await run({ action: 'start', title, description: desc, privacy, platforms: plats });
    if (d?.current) { setTitle(''); setDesc(''); }
  };
  const s = data.stream, cur = data.current;

  return (
    <div className="sched-grid">
      <div className="card compose">
        {cur ? <>
          <h3><span className="bubble red"><Icon name="live" /></span>{cur.title}</h3>
          <p className="note" style={{ margin: 0 }}>أُنشئ {dateTime(cur.startedAt)}. يبدأ البث في كل منصة تلقائياً عندما يصلها الفيديو من OBS.</p>
          {PL.filter(p => cur[p.k]).map(p => <PlatState key={p.k} p={p} d={cur[p.k]!} />)}
          {cur.youtube?.id && s && <p className="note" style={{ margin: 0 }}>
            <Icon name="youtube" /> يوتيوب {s.receiving ? <b className="okc">يستقبل الصورة من OBS</b> : 'لا يستقبل صورة بعد'}{s.health && s.receiving ? ` · جودة الاتصال: ${({ good: 'ممتازة', ok: 'مقبولة', bad: 'ضعيفة', noData: 'لا توجد بيانات' } as Record<string, string>)[s.health] || s.health}` : ''}
          </p>}
          <div className="row">
            <button className="btn danger" disabled={busy} onClick={() => run({ action: 'end' }, 'إنهاء البث في كل المنصات الآن؟')}><Icon name="stop" />إنهاء البث في كل المنصات</button>
            <button className="btn sec" disabled={busy} onClick={() => call(admin).then(setData).catch(e => setFormErr(e.message))}><Icon name="refresh" />تحديث الحالة</button>
          </div>
          <p className="note" style={{ margin: 0 }}>أوقف OBS (Stop Streaming) بعد الإنهاء. إيقاف OBS وحده ينهي بث يوتيوب تلقائياً بعد دقيقة تقريباً.</p>
        </> : <>
          <h3><span className="bubble"><Icon name="live" /></span>بث جديد</h3>
          <div className="field"><Icon name="pen" /><input placeholder="عنوان البث (مطلوب)" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></div>
          <textarea placeholder="وصف البث (اختياري)…" rows={4} maxLength={5000} value={desc} onChange={e => setDesc(e.target.value)} />
          <div className="lbl2">المنصات</div>
          <div className="plats">
            {PL.map(p => {
              const st = data[p.k];
              return (
                <button key={p.k} type="button" className={`plat-t ${plats.includes(p.k) ? 'on' : ''}`} onClick={() => toggle(p.k)}>
                  <span className={`bubble ${p.cls}`}><Icon name={p.k} /></span>
                  <span><b>{p.label}</b><small className={st.ready ? 'okc' : 'warn'}>{st.ready ? 'جاهز' : 'غير مربوط بعد'}</small></span>
                  <span className="tick"><Icon name="check" /></span>
                </button>
              );
            })}
          </div>
          {plats.includes('youtube') && <>
            <div className="lbl2">الظهور في يوتيوب</div>
            <div className="field"><Icon name="eye" />
              <select value={privacy} onChange={e => setPrivacy(e.target.value)}>
                <option value="public">عام</option><option value="unlisted">غير مدرج (بالرابط فقط)</option><option value="private">خاص (للتجربة)</option>
              </select>
            </div>
          </>}
          {PL.filter(p => plats.includes(p.k) && data[p.k].error).map(p => <p key={p.k} className="note warn" style={{ margin: 0 }}><b>{p.label}:</b> {data[p.k].error}</p>)}
          <div className="row"><button className="btn" disabled={busy} onClick={start}><Icon name="live" />{busy ? 'جارٍ الإنشاء…' : 'إنشاء البث'}</button></div>
        </>}
        {formErr && <p className="err">{formErr}</p>}
      </div>

      <div className="card">
        <h3><span className="bubble gold"><Icon name="gear" /></span>إعداد OBS (مرة واحدة)</h3>
        <ol className="steps">
          <li>ثبّت إضافة <a href="https://github.com/sorayuki/obs-multi-rtmp/releases" target="_blank" rel="noreferrer"><b dir="ltr">Multiple RTMP Outputs</b></a> ثم أعد تشغيل OBS. ستظهر لوحة «Multiple output».</li>
          <li><b>يوتيوب</b> في OBS ← Settings ← Stream: اختر Service = <b dir="ltr">Custom</b> والصق Server و Stream Key من الأسفل. هذا المفتاح ثابت ولا يتغير.</li>
          <li><b>فيسبوك</b> في لوحة Multiple output ← Add new target: الاسم «فيسبوك»، والـ Server والمفتاح تنسخهما من هنا بعد «إنشاء البث» لأنهما يتغيران كل بث. اختر «Sync start with OBS» ليبدأ مع زر OBS.</li>
          <li>سرعة الرفع يجب أن تكفي بثين معاً (مثلاً 2 × 4500 kbps لدقة 1080p).</li>
        </ol>
        {s ? <>
          <Copy label="Server (يوتيوب)" value={s.server} />
          <Copy label="Stream Key (يوتيوب، ثابت)" value={s.key} secret />
        </> : data.youtube.ready
          ? <button className="btn sec" disabled={busy} onClick={() => run({ action: 'prepare' })}><Icon name="key" />إظهار مفتاح يوتيوب الثابت</button>
          : <p className="note warn">{data.youtube.error}</p>}
        <p className="note"><b>فيسبوك:</b> يحتاج مفتاح الصفحة صلاحية <b dir="ltr">publish_video</b>. إن ظهر خطأ صلاحية، أنشئ مفتاح صفحة جديداً بهذه الصلاحية واحفظه في الإعدادات.<br /><b>يوتيوب:</b> يجب تفعيل البث المباشر في القناة من <span dir="ltr">youtube.com/features</span>، وأول تفعيل قد ينتظر 24 ساعة.</p>
      </div>
    </div>
  );
}
