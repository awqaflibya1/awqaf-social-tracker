'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { AdminLogin, ADMIN_SKEY } from '../Admin';
import { Empty } from '../ui';
import { dateTime, fmt } from '@/lib/format';
import type { YtComment, YtStatus, YtThread, YtVideo } from '@/lib/types';

// يوتيوب داخل «المنصات > يوتيوب»: الفيديوهات بلايكاتها وتعليقاتها، وعرض التعليقات والرد عليها.
// القراءة بمفتاح اللوحة، والرد بمفتاح الأدمن وبعد ربط القناة بحساب جوجل.
const KEY = 'awqafKey';
type Page<T> = { items: T[]; next: string | null };

async function get<T>(params: Record<string, string | undefined>): Promise<T> {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  const r = await fetch(`/api/youtube?${q}`, { headers: { 'x-access-key': localStorage.getItem(KEY) || '' }, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'تعذّر الاتصال بيوتيوب');
  return j as T;
}
async function post<T>(admin: string, body: object): Promise<T> {
  const r = await fetch('/api/youtube', { method: 'POST', headers: { 'x-admin-key': admin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { sessionStorage.removeItem(ADMIN_SKEY); throw Object.assign(new Error('مفتاح الأدمن غير صحيح'), { admin: true }); }
  if (!r.ok) throw new Error(j.error || 'حدث خطأ');
  return j as T;
}

// PT1H2M3S → 1:02:03
// 1080 → 1080p، 2160 → 4K
const resLabel = (h: number) => h >= 2160 ? '4K' : h >= 1440 ? '1440p' : `${h}p`;
const dur = (d: string | null) => {
  const m = d?.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return '';
  const [h, mi, s] = [+(m[1] || 0), +(m[2] || 0), +(m[3] || 0)];
  return (h ? `${h}:${String(mi).padStart(2, '0')}` : `${mi}`) + `:${String(s).padStart(2, '0')}`;
};

export function YouTube() {
  const [tab, setTab] = useState<'videos' | 'latest'>('videos');
  const [videos, setVideos] = useState<Page<YtVideo> | null>(null);
  const [st, setSt] = useState<YtStatus | null>(null);
  const [open, setOpen] = useState<YtVideo | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [admin, setAdmin] = useState<string | null>(null);
  const [askAdmin, setAskAdmin] = useState(false);
  const [adminErr, setAdminErr] = useState('');
  useEffect(() => { setAdmin(sessionStorage.getItem(ADMIN_SKEY)); }, []);

  const more = useCallback(async (page?: string) => {
    setBusy(true); setErr('');
    try {
      const j = await get<{ videos: YtVideo[]; next: string | null; status: YtStatus }>({ view: 'videos', page });
      setVideos(v => ({ items: [...(page && v ? v.items : []), ...j.videos], next: j.next }));
      setSt(j.status);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { more(); }, [more]);

  // يطلب مفتاح الأدمن عند الحاجة ثم ينفّذ.
  const needAdmin = () => { setAskAdmin(true); setAdminErr(''); return null; };
  const onAdminFail = (e: unknown) => { if ((e as { admin?: boolean }).admin) { setAdmin(null); setAskAdmin(true); setAdminErr('مفتاح الأدمن غير صحيح'); return true; } return false; };

  const connect = async () => {
    if (!admin) return needAdmin();
    try { location.href = (await post<{ url: string }>(admin, { action: 'connect' })).url; }
    catch (e) { if (!onAdminFail(e)) setErr((e as Error).message); }
  };
  const unlink = async () => {
    if (!admin) return needAdmin();
    if (!confirm('فصل ربط القناة؟ لن يعود الرد من اللوحة ممكناً حتى تعيد الربط.')) return;
    try { setSt((await post<{ status: YtStatus }>(admin, { action: 'disconnect' })).status); }
    catch (e) { if (!onAdminFail(e)) setErr((e as Error).message); }
  };
  const sendReply = async (parentId: string, text: string): Promise<YtComment | null> => {
    if (!admin) { needAdmin(); return null; }
    try { return (await post<{ comment: YtComment }>(admin, { action: 'reply', parentId, text })).comment; }
    catch (e) { if (onAdminFail(e)) return null; throw e; }
  };

  const ctx = { canReply: !!st?.connected, sendReply };

  return (
    <div className="yt">
      <h3 className="yt-head"><span className="bubble yt"><Icon name="youtube" /></span>فيديوهات القناة وتعليقاتها</h3>

      <ConnectBar st={st} admin={!!admin} onConnect={connect} onUnlink={unlink} />
      {askAdmin && !admin && (
        <AdminLogin error={adminErr} note="الرد على التعليقات وربط القناة للأدمن فقط. أدخل مفتاح الأدمن مرة واحدة لهذه الجلسة."
          onSubmit={k => { sessionStorage.setItem(ADMIN_SKEY, k); setAdmin(k); setAskAdmin(false); }} />
      )}

      {open ? (
        <VideoComments video={open} onBack={() => setOpen(null)} ctx={ctx} />
      ) : (
        <>
          <div className="seg">
            <button className={tab === 'videos' ? 'on' : ''} onClick={() => setTab('videos')}><Icon name="video" />الفيديوهات</button>
            <button className={tab === 'latest' ? 'on' : ''} onClick={() => setTab('latest')}><Icon name="comment" />أحدث التعليقات</button>
          </div>
          {err && <div className="banner"><Icon name="alert" /><div>{err}</div></div>}
          {tab === 'videos' ? (
            <div className="list">
              {videos?.items.map(v => <VideoItem key={v.id} v={v} onOpen={() => { setOpen(v); scrollTo({ top: 0, behavior: 'smooth' }); }} />)}
              {videos && !videos.items.length && <Empty>لا توجد فيديوهات.</Empty>}
              {!videos && busy && <Empty>جارٍ التحميل…</Empty>}
              {videos?.next && <button className="btn sec" disabled={busy} onClick={() => more(videos.next!)}><Icon name="down" />{busy ? 'جارٍ التحميل…' : 'فيديوهات أقدم'}</button>}
            </div>
          ) : (
            <Comments ctx={ctx} videos={videos?.items || []} onOpenVideo={v => setOpen(v)} />
          )}
        </>
      )}
    </div>
  );
}

function ConnectBar({ st, admin, onConnect, onUnlink }: { st: YtStatus | null; admin: boolean; onConnect: () => void; onUnlink: () => void }) {
  if (!st) return null;
  if (st.connected) return (
    <div className="yt-conn ok"><Icon name="check" /><span>الرد مفعّل باسم القناة{st.channelTitle ? ` «${st.channelTitle}»` : ''}.</span>
      {admin && <button className="lnk" onClick={onUnlink}>فصل</button>}</div>
  );
  if (!st.client) return (
    <div className="yt-conn"><Icon name="lock" /><span>العرض يعمل الآن. للرد من اللوحة: أضف <b>Google Client ID</b> و<b>Client Secret</b> في الإعدادات، ثم اضغط «ربط القناة» هنا (الخطوات في README).</span></div>
  );
  return (
    <div className="yt-conn"><Icon name="link" /><span>للرد على التعليقات من اللوحة اربط قناة الهيئة بحساب جوجل المدير لها.</span>
      <button className="btn" onClick={onConnect}><Icon name="youtube" />ربط القناة</button></div>
  );
}

function VideoItem({ v, onOpen }: { v: YtVideo; onOpen: () => void }) {
  return (
    <div className="item yt-video">
      <a className="thumb" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noopener">
        {v.thumb && <img src={v.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}
        {v.duration && <em>{dur(v.duration)}</em>}
      </a>
      <div className="body">
        <div className="ttl">{v.title}</div>
        <div className="meta">
          {v.publishedAt && <span className="chip"><Icon name="calendar" />{dateTime(v.publishedAt)}</span>}
          <span className="chip"><Icon name="eye" />{fmt(v.views)}</span>
          <span className="chip like"><Icon name="heart" />{fmt(v.likes)}</span>
          <span className="chip"><Icon name="comment" />{fmt(v.comments)}</span>
          <span className="chip" title={v.height ? 'دقة الملف الأصلي المرفوع' : 'الدقة الدقيقة تظهر بعد ربط القناة'}><Icon name="video" />{v.height ? resLabel(v.height) : v.hd ? 'HD' : 'SD'}</span>
        </div>
      </div>
      <div className="yt-acts">
        <a className="btn sec dl" href={`https://studio.youtube.com/video/${v.id}/edit`} target="_blank" rel="noopener"
          title="تحميل من YouTube Studio: افتح القائمة ⋮ بجانب «حفظ» ثم «تنزيل». يتطلب الدخول بحساب مدير القناة"><Icon name="download" />تحميل</a>
        <button className="btn sec" onClick={onOpen} disabled={v.comments === 0}><Icon name="comment" />التعليقات</button>
      </div>
    </div>
  );
}

type Ctx = { canReply: boolean; sendReply: (parentId: string, text: string) => Promise<YtComment | null> };

function VideoComments({ video, onBack, ctx }: { video: YtVideo; onBack: () => void; ctx: Ctx }) {
  return (
    <>
      <button className="btn sec back" onClick={onBack}><span className="rot"><Icon name="up" /></span>كل الفيديوهات</button>
      <VideoItem v={video} onOpen={() => window.open(`https://www.youtube.com/watch?v=${video.id}`, '_blank')} />
      <Comments ctx={ctx} video={video.id} />
    </>
  );
}

function Comments({ ctx, video, videos, onOpenVideo }: { ctx: Ctx; video?: string; videos?: YtVideo[]; onOpenVideo?: (v: YtVideo) => void }) {
  const [data, setData] = useState<Page<YtThread> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const load = useCallback(async (page?: string) => {
    setBusy(true); setErr('');
    try {
      const j = await get<{ threads: YtThread[]; next: string | null }>({ view: 'comments', video, page });
      setData(d => ({ items: [...(page && d ? d.items : []), ...j.threads], next: j.next }));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [video]);
  useEffect(() => { setData(null); load(); }, [load]);
  const update = (t: YtThread) => setData(d => d && ({ ...d, items: d.items.map(x => x.id === t.id ? t : x) }));
  const items = (data?.items || []).filter(t => !onlyOpen || !t.answered);
  const waiting = (data?.items || []).filter(t => !t.answered).length;

  return (
    <div className="list">
      <div className="yt-filter">
        <label><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />بدون رد من القناة فقط</label>
        {data && <span className="chip">{fmt(waiting)} بانتظار الرد من {fmt(data.items.length)}</span>}
        <button className="iconbtn" title="تحديث" onClick={() => load()}><Icon name="refresh" /></button>
      </div>
      {err && <div className="banner"><Icon name="alert" /><div>{err}</div></div>}
      {items.map(t => {
        const v = videos?.find(x => x.id === t.videoId);
        return <Thread key={t.id} t={t} ctx={ctx} onChange={update}
          video={!video ? { title: v?.title || 'فيديو', open: v && onOpenVideo ? () => onOpenVideo(v) : undefined, url: `https://www.youtube.com/watch?v=${t.videoId}&lc=${t.id}` } : undefined} />;
      })}
      {data && !items.length && <Empty>{onlyOpen ? 'كل التعليقات المعروضة عليها رد من القناة.' : 'لا توجد تعليقات.'}</Empty>}
      {!data && busy && <Empty>جارٍ تحميل التعليقات…</Empty>}
      {data?.next && <button className="btn sec" disabled={busy} onClick={() => load(data.next!)}><Icon name="down" />{busy ? 'جارٍ التحميل…' : 'تعليقات أقدم'}</button>}
    </div>
  );
}

function CommentRow({ c, small }: { c: YtComment; small?: boolean }) {
  return (
    <div className={`cmt ${small ? 'rep' : ''} ${c.fromChannel ? 'mine' : ''}`}>
      {c.avatar ? <img src={c.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span className="av"><Icon name="user" /></span>}
      <div className="body">
        <div className="who"><b>{c.author}</b>{c.fromChannel && <span className="chip up">القناة</span>}{c.publishedAt && <small>{dateTime(c.publishedAt)}</small>}</div>
        <p>{c.text}</p>
        {c.likes > 0 && <small className="likes"><Icon name="heart" />{fmt(c.likes)}</small>}
      </div>
    </div>
  );
}

function Thread({ t, ctx, onChange, video }: { t: YtThread; ctx: Ctx; onChange: (t: YtThread) => void; video?: { title: string; url: string; open?: () => void } }) {
  const [box, setBox] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const loadAll = async () => {
    try { const j = await get<{ replies: YtComment[] }>({ view: 'replies', parent: t.id }); onChange({ ...t, replies: j.replies, answered: j.replies.some(r => r.fromChannel) }); }
    catch (e) { setErr((e as Error).message); }
  };
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const c = await ctx.sendReply(t.id, text);
      if (c) { onChange({ ...t, replies: [...t.replies, c], replyCount: t.replyCount + 1, answered: true }); setText(''); setBox(false); }
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className={`card thread ${t.answered ? '' : 'open'}`}>
      {video && (
        <div className="on-video"><Icon name="video" />
          {video.open ? <button className="lnk" onClick={video.open}>{video.title}</button> : <span>{video.title}</span>}
          <a href={video.url} target="_blank" rel="noopener" title="فتح على يوتيوب"><Icon name="ext" /></a>
        </div>
      )}
      <CommentRow c={t.top} />
      {t.replies.map(r => <CommentRow key={r.id} c={r} small />)}
      {t.replyCount > t.replies.length && <button className="lnk more" onClick={loadAll}>عرض كل الردود ({fmt(t.replyCount)})</button>}
      <div className="acts-row">
        {!t.answered && <span className="chip down">بدون رد</span>}
        {t.canReply ? (
          ctx.canReply
            ? !box && <button className="btn sec" onClick={() => setBox(true)}><Icon name="comment" />رد</button>
            : <small className="hint">اربط القناة لتتمكن من الرد</small>
        ) : <small className="hint">الردود مقفلة على هذا التعليق</small>}
      </div>
      {box && (
        <div className="compose reply">
          <textarea autoFocus rows={3} placeholder={`الرد على ${t.top.author}…`} value={text} maxLength={10000} onChange={e => setText(e.target.value)} />
          <div className="row">
            <button className="btn" disabled={busy || !text.trim()} onClick={send}><Icon name="send" />{busy ? 'جارٍ الإرسال…' : 'إرسال الرد'}</button>
            <button className="btn sec" disabled={busy} onClick={() => { setBox(false); setErr(''); }}>إلغاء</button>
          </div>
          <p className="note" style={{ margin: 0 }}>يُنشر الرد فوراً على يوتيوب باسم القناة.</p>
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
