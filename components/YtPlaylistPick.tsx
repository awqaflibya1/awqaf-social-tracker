'use client';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import { fmt } from '@/lib/format';
import type { YtPlaylist } from '@/lib/types';

// اختيار قوائم تشغيل يوتيوب للفيديو المجدول: قائمة منسدلة بقوائم القناة، وكل قائمة تُختار تظهر كشارة،
// مع إمكانية إنشاء قائمة جديدة في القناة مباشرة (تُختار تلقائياً). الفيديو يُضاف إليها بعد اكتمال رفعه.
// القوائم تُحفظ في الذاكرة بين الكتّاب حتى لا تُطلب من يوتيوب في كل مرة (كل قراءة وحدة من الحصة).
let cache: YtPlaylist[] | null = null;
const PRIV: Record<string, string> = { public: 'عامة', unlisted: 'غير مدرجة', private: 'خاصة' };

export function YtPlaylistPick({ admin, sel, setSel, ready }: { admin: string; sel: string[]; setSel: (v: string[]) => void; ready: boolean }) {
  const [lists, setLists] = useState<YtPlaylist[] | null>(cache);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [privacy, setPrivacy] = useState('public');
  const [busy, setBusy] = useState(false);

  const call = async (body: object) => {
    const r = await fetch('/api/schedule', { method: 'POST', headers: { 'x-admin-key': admin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'حدث خطأ');
    cache = j.playlists; setLists(j.playlists);
    return j as { playlists: YtPlaylist[]; created?: YtPlaylist };
  };
  const load = async () => { setErr(''); setBusy(true); try { await call({ action: 'yt-playlists' }); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  useEffect(() => { if (ready && !cache) load(); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async () => {
    const t = name.trim();
    if (!t) return setErr('اكتب اسم القائمة');
    setErr(''); setBusy(true);
    try {
      const j = await call({ action: 'yt-playlist-create', title: t, privacy });
      if (j.created) setSel([...sel, j.created.id]);
      setName(''); setAdding(false);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (!ready) return null;
  const all = lists || [];
  const title = (id: string) => all.find(p => p.id === id)?.title || id;
  const rest = all.filter(p => !sel.includes(p.id));
  return (
    <div className="pg-pick">
      <div className="lbl2">قوائم التشغيل في يوتيوب <small>(اختياري{sel.length ? `، ${fmt(sel.length)} مختارة` : ''})</small></div>
      <div className="field"><Icon name="youtube" />
        <select value="" disabled={busy && !lists} onChange={e => { const v = e.target.value; if (v === '+') setAdding(true); else if (v) setSel([...sel, v]); }}>
          <option value="">{!lists ? (busy ? 'جارٍ تحميل قوائم القناة…' : 'تعذّر تحميل القوائم') : rest.length ? 'اختر قائمة ليُضاف إليها الفيديو…' : all.length ? 'كل القوائم مختارة' : 'لا توجد قوائم في القناة بعد'}</option>
          {rest.map(p => <option key={p.id} value={p.id}>{p.title} ({fmt(p.count)} فيديو{p.privacy !== 'public' ? `، ${PRIV[p.privacy] || p.privacy}` : ''})</option>)}
          {lists && <option value="+">＋ إنشاء قائمة جديدة…</option>}
        </select>
      </div>
      {sel.length > 0 && (
        <div className="fb-picked">
          {sel.map(id => (
            <span key={id} className="chip fbp yt"><Icon name="youtube" />{title(id)}
              <button type="button" title="إزالة" onClick={() => setSel(sel.filter(x => x !== id))}>×</button></span>
          ))}
        </div>
      )}
      {adding ? (
        <div className="pl-new">
          <div className="field"><Icon name="pen" /><input placeholder="اسم القائمة الجديدة" maxLength={150} value={name} autoFocus
            onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); create(); } }} /></div>
          <div className="seg">
            {Object.entries(PRIV).map(([k, v]) => <button key={k} type="button" className={privacy === k ? 'on' : ''} onClick={() => setPrivacy(k)}>{v}</button>)}
          </div>
          <div className="pg-tools">
            <button type="button" className="btn" disabled={busy} onClick={create}><Icon name="check" />{busy ? 'جارٍ الإنشاء…' : 'إنشاء القائمة'}</button>
            <button type="button" className="btn sec" disabled={busy} onClick={() => { setAdding(false); setName(''); }}>إلغاء</button>
          </div>
        </div>
      ) : (
        <div className="pg-tools">
          {lists && <button type="button" className="btn sec" onClick={() => setAdding(true)}><Icon name="plus" />قائمة جديدة</button>}
          <button type="button" className="btn sec" disabled={busy} onClick={load}><Icon name="refresh" />تحديث القوائم</button>
          {sel.length > 0 && <button type="button" className="btn sec" onClick={() => setSel([])}>بدون قائمة</button>}
        </div>
      )}
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
    </div>
  );
}
