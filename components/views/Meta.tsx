'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { AdminLogin, ADMIN_SKEY } from '../Admin';
import { Empty } from '../ui';
import { dateTime, fmt } from '@/lib/format';
import type { FbPage, MetaComment, MetaNet, MetaPost, MetaThread } from '@/lib/types';

// فيسبوك وإنستغرام داخل «المنصات»: المنشورات وتعليقاتها والرد عليها.
// القراءة بمفتاح اللوحة، والرد بمفتاح الأدمن (يُنشر باسم الصفحة أو الحساب).
const KEY = 'awqafKey';
const NAME: Record<MetaNet, string> = { facebook: 'فيسبوك', instagram: 'إنستغرام' };
const CLS: Record<MetaNet, string> = { facebook: 'fb', instagram: 'ig' };
type Page<T> = { items: T[]; next: string | null };

async function get<T>(params: Record<string, string | undefined>): Promise<T> {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
  const r = await fetch(`/api/meta?${q}`, { headers: { 'x-access-key': localStorage.getItem(KEY) || '' }, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'تعذّر الاتصال');
  return j as T;
}
async function post<T>(admin: string, body: object): Promise<T> {
  const r = await fetch('/api/meta', { method: 'POST', headers: { 'x-admin-key': admin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && j.error === 'unauthorized') { sessionStorage.removeItem(ADMIN_SKEY); throw Object.assign(new Error('مفتاح الأدمن غير صحيح'), { admin: true }); }
  if (!r.ok) throw new Error(j.error || 'حدث خطأ');
  return j as T;
}

export function MetaComments({ net }: { net: MetaNet }) {
  const [posts, setPosts] = useState<Page<MetaPost> | null>(null);
  const [ready, setReady] = useState(true);
  const [open, setOpen] = useState<MetaPost | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [admin, setAdmin] = useState<string | null>(null);
  const [askAdmin, setAskAdmin] = useState(false);
  const [adminErr, setAdminErr] = useState('');
  // فيسبوك: كل الصفحات التي يديرها الحساب، والافتراضي الرئيسية.
  const [pages, setPages] = useState<FbPage[]>([]);
  const [page, setPage] = useState<string>('');
  useEffect(() => { setAdmin(sessionStorage.getItem(ADMIN_SKEY)); }, []);
  useEffect(() => {
    if (net !== 'facebook') return;
    get<{ pages: FbPage[]; main: string | null }>({ net, view: 'pages' })
      .then(j => { setPages(j.pages); setPage(p => p || j.main || j.pages[0]?.id || ''); }).catch(() => {});
  }, [net]);
  const pageParam = net === 'facebook' ? page || undefined : undefined;

  const more = useCallback(async (after?: string) => {
    setBusy(true); setErr('');
    try {
      const j = await get<{ posts: MetaPost[]; next: string | null; ready: boolean }>({ net, view: 'posts', after, page: pageParam });
      setReady(j.ready);
      setPosts(v => ({ items: [...(after && v ? v.items : []), ...j.posts], next: j.next }));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [net, pageParam]);
  useEffect(() => { if (net === 'facebook' && !page) return; setOpen(null); setPosts(null); more(); }, [more, net, page]);

  const sendReply = async (parentId: string, text: string): Promise<MetaComment | null> => {
    if (!admin) { setAskAdmin(true); setAdminErr(''); return null; }
    try { return (await post<{ comment: MetaComment }>(admin, { action: 'reply', net, parentId, text, page: pageParam })).comment; }
    catch (e) {
      if ((e as { admin?: boolean }).admin) { setAdmin(null); setAskAdmin(true); setAdminErr('مفتاح الأدمن غير صحيح'); return null; }
      throw e;
    }
  };

  return (
    <div className="yt">
      <h3 className="yt-head"><span className={`bubble ${CLS[net]}`}><Icon name={net} /></span>منشورات {NAME[net]} وتعليقاتها{net === 'facebook' && pages.length > 1 ? ' · كل الصفحات' : ''}</h3>
      {!ready && (
        <div className="yt-conn"><Icon name="lock" /><span>أضف <b>رقم صفحة فيسبوك</b> و<b>مفتاح الصفحة</b> في الإعدادات لعرض المنشورات والتعليقات والرد عليها{net === 'instagram' ? ' (حساب إنستغرام المربوط بالصفحة يُكتشف تلقائياً)' : ''}.</span></div>
      )}
      {net === 'facebook' && pages.length > 1 && (
        <div className="meta-page"><Icon name="facebook" /><b>الصفحة:</b>
          <select value={page} onChange={e => setPage(e.target.value)}>
            {pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <small className="hint">{pages.length} صفحة</small>
        </div>
      )}
      {askAdmin && !admin && (
        <AdminLogin error={adminErr} note="الرد على التعليقات للأدمن فقط. أدخل مفتاح الأدمن مرة واحدة لهذه الجلسة."
          onSubmit={k => { sessionStorage.setItem(ADMIN_SKEY, k); setAdmin(k); setAskAdmin(false); }} />
      )}
      {err && <div className="banner"><Icon name="alert" /><div>{err}</div></div>}
      {open ? (
        <>
          <button className="btn sec back" onClick={() => setOpen(null)}><span className="rot"><Icon name="up" /></span>كل المنشورات</button>
          <PostItem p={open} />
          <Comments net={net} post={open.id} page={pageParam} sendReply={sendReply} />
        </>
      ) : ready && (
        <div className="list">
          {posts?.items.map(p => <PostItem key={p.id} p={p} onOpen={() => { setOpen(p); scrollTo({ top: 0, behavior: 'smooth' }); }} />)}
          {posts && !posts.items.length && <Empty>لا توجد منشورات.</Empty>}
          {!posts && busy && <Empty>جارٍ التحميل…</Empty>}
          {posts?.next && <button className="btn sec" disabled={busy} onClick={() => more(posts.next!)}><Icon name="down" />{busy ? 'جارٍ التحميل…' : 'منشورات أقدم'}</button>}
        </div>
      )}
    </div>
  );
}

function PostItem({ p, onOpen }: { p: MetaPost; onOpen?: () => void }) {
  return (
    <div className="item yt-video">
      <a className="thumb" href={p.url || '#'} target="_blank" rel="noopener">
        {p.thumb && <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}
      </a>
      <div className="body">
        <div className="ttl">{p.text ? p.text.slice(0, 140) + (p.text.length > 140 ? '…' : '') : 'منشور بدون نص'}</div>
        <div className="meta">
          {p.date && <span className="chip"><Icon name="calendar" />{dateTime(p.date)}</span>}
          <span className="chip like"><Icon name="heart" />{fmt(p.likes)}</span>
          <span className="chip"><Icon name="comment" />{fmt(p.comments)}</span>
        </div>
      </div>
      {onOpen && <button className="btn sec" onClick={onOpen} disabled={p.comments === 0}><Icon name="comment" />التعليقات</button>}
    </div>
  );
}

type Send = (parentId: string, text: string) => Promise<MetaComment | null>;

function Comments({ net, post: postId, page, sendReply }: { net: MetaNet; post: string; page?: string; sendReply: Send }) {
  const [data, setData] = useState<Page<MetaThread> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const load = useCallback(async (after?: string) => {
    setBusy(true); setErr('');
    try {
      const j = await get<{ threads: MetaThread[]; next: string | null }>({ net, view: 'comments', post: postId, after, page });
      setData(d => ({ items: [...(after && d ? d.items : []), ...j.threads], next: j.next }));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [net, postId, page]);
  useEffect(() => { setData(null); load(); }, [load]);
  const update = (t: MetaThread) => setData(d => d && ({ ...d, items: d.items.map(x => x.id === t.id ? t : x) }));
  const items = (data?.items || []).filter(t => !onlyOpen || !t.answered);
  const waiting = (data?.items || []).filter(t => !t.answered).length;

  return (
    <div className="list">
      <div className="yt-filter">
        <label><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />بدون رد منّا فقط</label>
        {data && <span className="chip">{fmt(waiting)} بانتظار الرد من {fmt(data.items.length)}</span>}
        <button className="iconbtn" title="تحديث" onClick={() => load()}><Icon name="refresh" /></button>
      </div>
      {err && <div className="banner"><Icon name="alert" /><div>{err}</div></div>}
      {items.map(t => <Thread key={t.id} t={t} net={net} sendReply={sendReply} onChange={update} />)}
      {data && !items.length && <Empty>{onlyOpen ? 'كل التعليقات المعروضة عليها رد منّا.' : 'لا توجد تعليقات.'}</Empty>}
      {!data && busy && <Empty>جارٍ تحميل التعليقات…</Empty>}
      {data?.next && <button className="btn sec" disabled={busy} onClick={() => load(data.next!)}><Icon name="down" />{busy ? 'جارٍ التحميل…' : 'تعليقات أخرى'}</button>}
    </div>
  );
}

function CommentRow({ c, small }: { c: MetaComment; small?: boolean }) {
  return (
    <div className={`cmt ${small ? 'rep' : ''} ${c.mine ? 'mine' : ''}`}>
      {c.avatar ? <img src={c.avatar} alt="" referrerPolicy="no-referrer" loading="lazy" /> : <span className="av"><Icon name="user" /></span>}
      <div className="body">
        <div className="who"><b>{c.author}</b>{c.mine && <span className="chip up">نحن</span>}{c.date && <small>{dateTime(c.date)}</small>}</div>
        <p>{c.text}</p>
        {c.likes > 0 && <small className="likes"><Icon name="heart" />{fmt(c.likes)}</small>}
      </div>
    </div>
  );
}

function Thread({ t, net, sendReply, onChange }: { t: MetaThread; net: MetaNet; sendReply: Send; onChange: (t: MetaThread) => void }) {
  const [box, setBox] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const c = await sendReply(t.id, text);
      if (c) { onChange({ ...t, replies: [...t.replies, c], replyCount: t.replyCount + 1, answered: true }); setText(''); setBox(false); }
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className={`card thread ${t.answered ? '' : 'open'}`}>
      <CommentRow c={t.top} />
      {t.replies.map(r => <CommentRow key={r.id} c={r} small />)}
      {t.replyCount > t.replies.length && <small className="hint more">و{fmt(t.replyCount - t.replies.length)} ردود أخرى على {NAME[net]}</small>}
      <div className="acts-row">
        {!t.answered && <span className="chip down">بدون رد</span>}
        {t.canReply ? !box && <button className="btn sec" onClick={() => setBox(true)}><Icon name="comment" />رد</button>
          : <small className="hint">الردود مقفلة على هذا التعليق</small>}
      </div>
      {box && (
        <div className="compose reply">
          <textarea autoFocus rows={3} placeholder={`الرد على ${t.top.author}…`} value={text} maxLength={net === 'instagram' ? 2200 : 8000} onChange={e => setText(e.target.value)} />
          <div className="row">
            <button className="btn" disabled={busy || !text.trim()} onClick={send}><Icon name="send" />{busy ? 'جارٍ الإرسال…' : 'إرسال الرد'}</button>
            <button className="btn sec" disabled={busy} onClick={() => { setBox(false); setErr(''); }}>إلغاء</button>
          </div>
          <p className="note" style={{ margin: 0 }}>يُنشر الرد فوراً على {NAME[net]} باسم {net === 'facebook' ? 'الصفحة' : 'الحساب'}.</p>
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
