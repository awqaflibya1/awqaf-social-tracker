'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { AdminLogin, ADMIN_SKEY } from '../Admin';
import { PagePick } from '../PagePick';
import { Empty } from '../ui';
import { dateTime, fmt, TYPE } from '@/lib/format';
import type { FbPage, MetaComment, MetaPlatform, MetaPost, MetaStatus, MetaThread } from '@/lib/types';

// فيسبوك وإنستغرام داخل «المنصات»: المنشورات بإعجاباتها وتعليقاتها ومشاهداتها، وعرض التعليقات والرد عليها.
// القراءة بمفتاح اللوحة، والرد بمفتاح الأدمن (باسم الصفحة أو الحساب).
const KEY = 'awqafKey';
type Page<T> = { items: T[]; next: string | null };
const NAME: Record<MetaPlatform, { who: string; cls: string; items: string }> = {
  facebook: { who: 'الصفحة', cls: 'fb', items: 'منشورات الصفحة وتعليقاتها' },
  instagram: { who: 'الحساب', cls: 'ig', items: 'منشورات إنستغرام وتعليقاتها' },
};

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
  if (r.status === 401) { sessionStorage.removeItem(ADMIN_SKEY); throw Object.assign(new Error('مفتاح الأدمن غير صحيح'), { admin: true }); }
  if (!r.ok) throw new Error(j.error || 'حدث خطأ');
  return j as T;
}

export function Meta({ platform }: { platform: MetaPlatform }) {
  const n = NAME[platform];
  const [tab, setTab] = useState<'posts' | 'latest'>('posts');
  const [posts, setPosts] = useState<Page<MetaPost> | null>(null);
  const [st, setSt] = useState<MetaStatus | null>(null);
  const [open, setOpen] = useState<MetaPost | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [admin, setAdmin] = useState<string | null>(null);
  const [askAdmin, setAskAdmin] = useState(false);
  const [adminErr, setAdminErr] = useState('');
  // فيسبوك: كل الصفحات التي يديرها الحساب، والافتراضي الرئيسية.
  const [pages, setPages] = useState<FbPage[]>([]);
  const [main, setMain] = useState<string | null>(null);
  useEffect(() => { setAdmin(sessionStorage.getItem(ADMIN_SKEY)); }, []);
  useEffect(() => {
    if (platform !== 'facebook') return;
    get<{ pages: FbPage[]; main: string | null }>({ platform, view: 'pages' })
      .then(j => { setPages(j.pages); setMain(j.main); }).catch(() => {});
  }, [platform]);
  // الإحصاءات والتعليقات لصفحة الأوقاف الرئيسية فقط؛ الصفحات الأخرى للنشر وإعادة النشر.
  const fbPage = undefined;
  const others = pages.filter(p => p.id !== main);

  const more = useCallback(async (page?: string) => {
    setBusy(true); setErr('');
    try {
      const j = await get<{ posts: MetaPost[]; next: string | null; status: MetaStatus }>({ platform, view: 'posts', page, fbPage });
      setPosts(v => ({ items: [...(page && v ? v.items : []), ...j.posts], next: j.next }));
      setSt(j.status);
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [platform, fbPage]);
  useEffect(() => { setPosts(null); setOpen(null); setTab('posts'); more(); }, [more]);

  const sendReply = async (parentId: string, text: string): Promise<MetaComment | null> => {
    if (!admin) { setAskAdmin(true); setAdminErr(''); return null; }
    try { return (await post<{ comment: MetaComment }>(admin, { platform, action: 'reply', parentId, text, fbPage })).comment; }
    catch (e) {
      if ((e as { admin?: boolean }).admin) { setAdmin(null); setAskAdmin(true); setAdminErr('مفتاح الأدمن غير صحيح'); return null; }
      throw e;
    }
  };
  const share = async (url: string, ids: string[], text: string): Promise<ShareResult[] | null> => {
    if (!admin) { setAskAdmin(true); setAdminErr(''); return null; }
    try { return (await post<{ results: ShareResult[] }>(admin, { platform, action: 'share', url, pages: ids, text })).results; }
    catch (e) {
      if ((e as { admin?: boolean }).admin) { setAdmin(null); setAskAdmin(true); setAdminErr('مفتاح الأدمن غير صحيح'); return null; }
      throw e;
    }
  };
  const moderate = async (id: string, action: 'delete' | 'hide' | 'unhide'): Promise<boolean> => {
    if (!admin) { setAskAdmin(true); setAdminErr(''); return false; }
    try { await post(admin, { platform, action, id, fbPage }); return true; }
    catch (e) {
      if ((e as { admin?: boolean }).admin) { setAdmin(null); setAskAdmin(true); setAdminErr('مفتاح الأدمن غير صحيح'); return false; }
      throw e;
    }
  };
  const ctx: Ctx = { platform, fbPage, who: n.who, sendReply, moderate };
  const shareCtx = platform === 'facebook' && others.length ? { pages: others, share } : undefined;

  return (
    <div className={`yt metasec ${n.cls}`}>
      <h3 className="yt-head"><span className={`bubble ${n.cls}`}><Icon name={platform} /></span>{n.items}</h3>
      {st && !st.configured && <div className="yt-conn"><Icon name="lock" /><span>{st.error || 'أضف مفتاح فيسبوك من قسم الإعدادات'}</span></div>}
      {st?.configured && (
        <div className="yt-conn ok"><Icon name="check" /><span>متصل {platform === 'instagram' && st.username ? `بالحساب @${st.username}` : st.name ? `بالصفحة «${st.name}»` : ''}. الرد على التعليقات للأدمن فقط، ويُنشر باسم {n.who}.</span></div>
      )}
      {askAdmin && !admin && (
        <AdminLogin error={adminErr} note="الرد على التعليقات وحذفها للأدمن فقط. أدخل مفتاح الأدمن مرة واحدة لهذه الجلسة."
          onSubmit={k => { sessionStorage.setItem(ADMIN_SKEY, k); setAdmin(k); setAskAdmin(false); }} />
      )}

      {open ? (
        <>
          <button className="btn sec back" onClick={() => setOpen(null)}><span className="rot"><Icon name="up" /></span>كل المنشورات</button>
          <PostItem p={open} />
          <Comments ctx={ctx} post={open.id} />
        </>
      ) : st?.configured !== false && (
        <>
          <div className="seg">
            <button className={tab === 'posts' ? 'on' : ''} onClick={() => setTab('posts')}><Icon name="image" />المنشورات</button>
            <button className={tab === 'latest' ? 'on' : ''} onClick={() => setTab('latest')}><Icon name="comment" />أحدث التعليقات</button>
          </div>
          {err && <div className="banner"><Icon name="alert" /><div>{err}</div></div>}
          {tab === 'posts' ? (
            <div className="list">
              {posts?.items.map(p => <PostItem key={p.id} p={p} share={shareCtx} onOpen={() => { setOpen(p); scrollTo({ top: 0, behavior: 'smooth' }); }} />)}
              {posts && !posts.items.length && <Empty>لا توجد منشورات.</Empty>}
              {!posts && busy && <Empty>جارٍ التحميل…</Empty>}
              {posts?.next && <button className="btn sec" disabled={busy} onClick={() => more(posts.next!)}><Icon name="down" />{busy ? 'جارٍ التحميل…' : 'منشورات أقدم'}</button>}
              {posts && posts.items.length > 0 && !posts.items.some(p => p.views != null || p.reach != null) && (
                <p className="note">المشاهدات والوصول تظهر عندما يملك المفتاح صلاحية الإحصاءات ({platform === 'facebook' ? 'read_insights' : 'instagram_manage_insights'}).</p>
              )}
            </div>
          ) : (
            <Comments ctx={ctx} posts={posts?.items || []} onOpenPost={p => setOpen(p)} />
          )}
        </>
      )}
    </div>
  );
}

type ShareResult = { id: string; ok: boolean; url?: string; error?: string };
type ShareCtx = { pages: FbPage[]; share: (url: string, ids: string[], text: string) => Promise<ShareResult[] | null> };

function PostItem({ p, onOpen, share }: { p: MetaPost; onOpen?: () => void; share?: ShareCtx }) {
  const [box, setBox] = useState(false);
  return (
    <div className="item yt-video meta-post">
      <a className="thumb" href={p.url} target="_blank" rel="noopener">
        {p.thumb ? <img src={p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="ph"><Icon name="text" /></span>}
        <em>{TYPE[p.type] || p.type}</em>
      </a>
      <div className="body">
        <div className="ttl">{p.text ? p.text.slice(0, 160) + (p.text.length > 160 ? '…' : '') : '—'}</div>
        <div className="meta">
          {p.date && <span className="chip"><Icon name="calendar" />{dateTime(p.date)}</span>}
          {p.views != null && <span className="chip" title="المشاهدات"><Icon name="eye" />{fmt(p.views)}</span>}
          {p.reach != null && <span className="chip" title="الوصول (حسابات فريدة)"><Icon name="users" />{fmt(p.reach)}</span>}
          <span className="chip like" title="الإعجابات والتفاعلات"><Icon name="heart" />{fmt(p.likes)}</span>
          <span className="chip" title="التعليقات"><Icon name="comment" />{fmt(p.comments)}</span>
          {p.shares != null && <span className="chip" title="المشاركات"><Icon name="share" />{fmt(p.shares)}</span>}
          {p.saved != null && <span className="chip" title="الحفظ"><Icon name="bookmark" />{fmt(p.saved)}</span>}
        </div>
      </div>
      <div className="yt-acts">
        <a className="btn sec" href={p.url} target="_blank" rel="noopener"><Icon name="ext" />فتح</a>
        {onOpen && <button className="btn sec" onClick={onOpen} disabled={p.comments === 0}><Icon name="comment" />التعليقات</button>}
        {share && <button className="btn sec" onClick={() => setBox(b => !b)}><Icon name="share" />إعادة نشر</button>}
      </div>
      {share && box && <SharePanel url={p.url} ctx={share} onClose={() => setBox(false)} />}
    </div>
  );
}

// إعادة نشر منشور صفحة الأوقاف على الصفحات الأخرى (مشاركة برابط المنشور).
function SharePanel({ url, ctx, onClose }: { url: string; ctx: ShareCtx; onClose: () => void }) {
  const [sel, setSel] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<ShareResult[] | null>(null);
  const name = (id: string) => ctx.pages.find(p => p.id === id)?.name || id;
  const go = async () => {
    if (!confirm(`نشر هذا المنشور الآن على ${sel.length} صفحة؟`)) return;
    setBusy(true); setErr('');
    try { const r = await ctx.share(url, sel, text); if (r) setRes(r); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="compose reply share-box">
      <PagePick label="إعادة النشر على صفحات أخرى" pages={ctx.pages} sel={sel} setSel={setSel} />
      <textarea rows={2} placeholder="نص يظهر فوق المشاركة (اختياري)" value={text} onChange={e => setText(e.target.value)} />
      <div className="row">
        <button className="btn" disabled={busy || !sel.length} onClick={go}><Icon name="share" />{busy ? 'جارٍ النشر…' : `نشر على ${sel.length} صفحة`}</button>
        <button className="btn sec" disabled={busy} onClick={onClose}>إغلاق</button>
      </div>
      {res && <div className="share-res">{res.map(r => r.ok
        ? <span key={r.id} className="chip up">{name(r.id)} ✓{r.url && <a href={r.url} target="_blank" rel="noopener"><Icon name="ext" /></a>}</span>
        : <small key={r.id} className="err">{name(r.id)}: {r.error}</small>)}</div>}
      {err && <p className="err">{err}</p>}
    </div>
  );
}

type Ctx = { platform: MetaPlatform; fbPage?: string; who: string; sendReply: (parentId: string, text: string) => Promise<MetaComment | null>; moderate: (id: string, action: 'delete' | 'hide' | 'unhide') => Promise<boolean> };

function Comments({ ctx, post, posts, onOpenPost }: { ctx: Ctx; post?: string; posts?: MetaPost[]; onOpenPost?: (p: MetaPost) => void }) {
  const [data, setData] = useState<Page<MetaThread> & { titles?: Record<string, string> } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(false);
  const load = useCallback(async (page?: string) => {
    setBusy(true); setErr('');
    try {
      const j = await get<{ threads: MetaThread[]; next: string | null; posts?: Record<string, string> }>({ platform: ctx.platform, view: 'comments', post, page, fbPage: ctx.fbPage });
      setData(d => ({ items: [...(page && d ? d.items : []), ...j.threads], next: j.next, titles: j.posts || d?.titles }));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  }, [ctx.platform, ctx.fbPage, post]);
  useEffect(() => { setData(null); load(); }, [load]);
  const update = (t: MetaThread | null, id?: string) => setData(d => d && ({ ...d, items: t ? d.items.map(x => x.id === t.id ? t : x) : d.items.filter(x => x.id !== id) }));
  const anon = (data?.items || []).some(t => t.top.anon);
  const items = (data?.items || []).filter(t => !onlyOpen || !t.answered);
  const waiting = (data?.items || []).filter(t => !t.answered).length;

  return (
    <div className="list">
      <div className="yt-filter">
        <label><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />بدون رد من {ctx.who} فقط</label>
        {data && <span className="chip">{fmt(waiting)} بانتظار الرد من {fmt(data.items.length)}</span>}
        <button className="iconbtn" title="تحديث" onClick={() => load()}><Icon name="refresh" /></button>
      </div>
      {!post && <p className="note" style={{ margin: 0 }}>أحدث التعليقات على آخر 10 منشورات.</p>}
      {err && <div className="banner"><Icon name="alert" /><div>{err}</div></div>}
      {anon && <p className="note" style={{ margin: 0 }}>فيسبوك لا يرسل أسماء المعلّقين للوحة حتى توافق Meta على «الوصول المتقدم» لصلاحية pages_read_user_content (مراجعة التطبيق). التعليق والرد والحذف تعمل بدونه.</p>}
      {items.map(t => {
        const p = posts?.find(x => x.id === t.postId);
        const title = (p?.text || data?.titles?.[t.postId] || 'منشور').slice(0, 80);
        return <Thread key={t.id} t={t} ctx={ctx} onChange={update} onRemove={() => update(null, t.id)}
          on={!post ? { title, open: p && onOpenPost ? () => onOpenPost(p) : undefined, url: p?.url } : undefined} />;
      })}
      {data && !items.length && <Empty>{onlyOpen ? `كل التعليقات المعروضة عليها رد من ${ctx.who}.` : 'لا توجد تعليقات.'}</Empty>}
      {!data && busy && <Empty>جارٍ تحميل التعليقات…</Empty>}
      {data?.next && <button className="btn sec" disabled={busy} onClick={() => load(data.next!)}><Icon name="down" />{busy ? 'جارٍ التحميل…' : 'تعليقات أقدم'}</button>}
    </div>
  );
}

function CommentRow({ c, small, ctx, onChange, onRemove }: { c: MetaComment; small?: boolean; ctx: Ctx; onChange: (c: MetaComment) => void; onRemove: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const act = async (action: 'delete' | 'hide' | 'unhide') => {
    if (action === 'delete' && !confirm(`حذف تعليق ${c.author} نهائياً من ${ctx.platform === 'facebook' ? 'فيسبوك' : 'إنستغرام'}؟ لا يمكن التراجع.`)) return;
    setBusy(true); setErr('');
    try {
      if (!(await ctx.moderate(c.id, action))) return;
      if (action === 'delete') onRemove(); else onChange({ ...c, hidden: action === 'hide' });
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className={`cmt ${small ? 'rep' : ''} ${c.mine ? 'mine' : ''} ${c.hidden ? 'hidden-c' : ''}`}>
      <span className="av"><Icon name="user" /></span>
      <div className="body">
        <div className="who"><b>{c.author}</b>{c.mine && <span className="chip up">{ctx.who}</span>}{c.hidden && <span className="chip">مخفي</span>}{c.publishedAt && <small>{dateTime(c.publishedAt)}</small>}</div>
        <p>{c.text}</p>
        <div className="cmt-acts">
          {c.likes > 0 && <small className="likes"><Icon name="heart" />{fmt(c.likes)}</small>}
          {!c.mine && <button className="lnk" disabled={busy} onClick={() => act(c.hidden ? 'unhide' : 'hide')}>{c.hidden ? 'إظهار' : 'إخفاء'}</button>}
          <button className="lnk danger" disabled={busy} onClick={() => act('delete')}>حذف</button>
        </div>
        {err && <p className="err">{err}</p>}
      </div>
    </div>
  );
}

function Thread({ t, ctx, onChange, onRemove, on }: { t: MetaThread; ctx: Ctx; onChange: (t: MetaThread) => void; onRemove: () => void; on?: { title: string; url?: string; open?: () => void } }) {
  const [box, setBox] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const loadAll = async () => {
    try { const j = await get<{ replies: MetaComment[] }>({ platform: ctx.platform, view: 'replies', parent: t.id, fbPage: ctx.fbPage }); onChange({ ...t, replies: j.replies, answered: j.replies.some(r => r.mine) }); }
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
      {on && (
        <div className="on-video"><Icon name="image" />
          {on.open ? <button className="lnk" onClick={on.open}>{on.title}</button> : <span>{on.title}</span>}
          {on.url && <a href={on.url} target="_blank" rel="noopener" title="فتح المنشور"><Icon name="ext" /></a>}
        </div>
      )}
      <CommentRow c={t.top} ctx={ctx} onChange={c => onChange({ ...t, top: c })} onRemove={onRemove} />
      {t.replies.map(r => <CommentRow key={r.id} c={r} small ctx={ctx}
        onChange={c => onChange({ ...t, replies: t.replies.map(x => x.id === c.id ? c : x) })}
        onRemove={() => { const replies = t.replies.filter(x => x.id !== r.id); onChange({ ...t, replies, replyCount: Math.max(0, t.replyCount - 1), answered: replies.some(x => x.mine) }); }} />)}
      {t.replyCount > t.replies.length && <button className="lnk more" onClick={loadAll}>عرض كل الردود ({fmt(t.replyCount)})</button>}
      <div className="acts-row">
        {!t.answered && <span className="chip down">بدون رد</span>}
        {t.canReply ? !box && <button className="btn sec" onClick={() => setBox(true)}><Icon name="comment" />رد</button>
          : <small className="hint">الردود مقفلة على هذا التعليق</small>}
      </div>
      {box && (
        <div className="compose reply">
          <textarea autoFocus rows={3} placeholder={`الرد على ${t.top.author}…`} value={text} maxLength={ctx.platform === 'instagram' ? 2200 : 8000} onChange={e => setText(e.target.value)} />
          <div className="row">
            <button className="btn" disabled={busy || !text.trim()} onClick={send}><Icon name="send" />{busy ? 'جارٍ الإرسال…' : 'إرسال الرد'}</button>
            <button className="btn sec" disabled={busy} onClick={() => { setBox(false); setErr(''); }}>إلغاء</button>
          </div>
          <p className="note" style={{ margin: 0 }}>يُنشر الرد فوراً باسم {ctx.who}.</p>
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
