// فيسبوك وإنستغرام (Meta Graph API): قائمة المنشورات بإحصاءاتها، التعليقات، والرد عليها باسم الصفحة/الحساب.
// يستعمل نفس مفاتيح الإعدادات التي يستعملها الجمع اليومي: FB_PAGE_ID و FB_PAGE_TOKEN،
// وأي صفحة أخرى يديرها الحساب عبر fbPage (مفاتيحها من توكن المستخدم، انظر lib/fbpages.ts)
// (وإنستغرام يُكتشف تلقائياً من الصفحة، أو IG_ACCESS_TOKEN / IG_USER_ID إن وُجدا).
import { getSetting } from './settings';
import { mainPageId, pageToken } from './fbpages';
import { linkedInstagram } from './instagram-link';
import type { MetaComment, MetaPlatform, MetaPost, MetaStatus, MetaThread } from './types';

export class MetaError extends Error { constructor(msg: string, public status = 502) { super(msg); } }

const V = () => process.env.FB_GRAPH_VERSION || 'v23.0';

// رسائل أخطاء Meta الشائعة بالعربي.
function explain(e: any, fallback: string): string {
  const code = e?.code, sub = e?.error_subcode, msg = String(e?.message || '');
  if (code === 190) {
    // نذكر رسالة Meta الأصلية مع التفسير، لأن أسباب 190 كثيرة.
    const why: Record<number, string> = {
      463: 'انتهت صلاحية المفتاح (غالباً مفتاح قصير الأمد لساعة أو ساعتين)',
      460: 'تغيّرت كلمة مرور حساب فيسبوك الذي أنشأ المفتاح، فأُلغي المفتاح',
      464: 'حساب فيسبوك الذي أنشأ المفتاح يحتاج تأكيداً من فيسبوك',
      467: 'المفتاح أُلغي (خروج من الحساب، أو إزالة التطبيق، أو تغيير الصلاحيات)',
      492: 'صاحب المفتاح لم يعد له دور مدير على الصفحة',
    };
    return `مفتاح فيسبوك لم يعد صالحاً: ${why[sub] || 'رفضه فيسبوك'}. احفظ توكن المستخدم الممدّد من جديد في الإعدادات (الخطوات في README). رسالة فيسبوك: ${msg.slice(0, 160)}`;
  }
  if (code === 4 || code === 17 || code === 32 || code === 613) return 'تجاوزنا حد الطلبات المسموح من Meta مؤقتاً. حاول بعد دقائق';
  if (code === 10 || code === 200 || /permission/i.test(msg)) {
    if (/pages_manage_engagement/.test(msg)) return 'المفتاح لا يملك صلاحية الرد أو الحذف. أعد إنشاءه مع pages_manage_engagement';
    if (/instagram_manage_comments|instagram_business_manage_comments/.test(msg)) return 'المفتاح لا يملك صلاحية الرد أو الحذف على إنستغرام. أعد إنشاءه مع instagram_manage_comments';
    return `المفتاح لا يملك الصلاحية المطلوبة (${msg.slice(0, 120)})`;
  }
  if (code === 100 && /does not exist|Unsupported/.test(msg)) return 'العنصر غير موجود أو حُذف، أو أن المفتاح لا يصل إليه';
  return msg || fallback;
}

type Ctx = { base: string; token: string; id: string; name: string; username?: string };

async function call(ctx: { base: string; token: string }, path: string, params: Record<string, string | undefined> = {}, method: 'GET' | 'POST' | 'DELETE' = 'GET') {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '') as [string, string][]);
  q.set('access_token', ctx.token);
  const r = method !== 'POST'
    ? await fetch(`${ctx.base}/${path}?${q}`, { method, cache: 'no-store' })
    : await fetch(`${ctx.base}/${path}`, { method: 'POST', body: q, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new MetaError(explain(j.error, `خطأ من Meta (${r.status})`), r.status === 400 || r.status === 403 ? r.status : 502);
  return j;
}

// تخزين مؤقت لمعرّف الصفحة/الحساب واسمه، حتى لا نسأل عنه مع كل طلب.
const cache: Record<'ig', { key: string; ctx: Ctx; at: number } | null> = { ig: null };
const cached = (k: 'ig', key: string) => { const x = cache[k]; return x && x.key === key && Date.now() - x.at < 10 * 60_000 ? x.ctx : null; };

// صفحة فيسبوك: fbPage إن طُلبت (من صفحات الحساب)، وإلا الرئيسية.
const fbCache = new Map<string, { ctx: Ctx; at: number }>();
async function fbCtx(fbPage?: string): Promise<Ctx> {
  if (fbPage && !/^\d+$/.test(fbPage)) throw new MetaError('رقم الصفحة غير صحيح', 400);
  const id = fbPage || await mainPageId();
  if (!id) throw new MetaError('أضف رقم صفحة فيسبوك من قسم الإعدادات', 409);
  const token = await pageToken(id);
  if (!token) throw new MetaError(fbPage ? 'لا يوجد مفتاح لهذه الصفحة. أعد حفظ توكن المستخدم الممدّد في الإعدادات' : 'أضف مفتاح صفحة فيسبوك أو توكن المستخدم الممدّد من قسم الإعدادات', 409);
  const key = `${id}|${token.slice(-12)}`;
  const hit = fbCache.get(key); if (hit && Date.now() - hit.at < 10 * 60_000) return hit.ctx;
  const base = `https://graph.facebook.com/${V()}`;
  const pg = await call({ base, token }, id, { fields: 'id,name' });
  const fb = { base, token, id: pg.id, name: pg.name || '' };
  fbCache.set(key, { ctx: fb, at: Date.now() });
  return fb;
}

async function igCtx(): Promise<Ctx> {
  const igToken = await getSetting('IG_ACCESS_TOKEN');
  let id = await getSetting('IG_USER_ID'), base: string, token: string;
  if (igToken) { base = `https://graph.instagram.com/${V()}`; token = igToken; id = id || 'me'; }
  else {
    const mainToken = await pageToken();
    if (!mainToken) throw new MetaError('أضف مفتاح فيسبوك (المربوط بإنستغرام) من قسم الإعدادات', 409);
    base = `https://graph.facebook.com/${V()}`; token = mainToken;
  }
  const key = `${id || ''}|${token.slice(-12)}|ig`;
  const hit = cached('ig', key); if (hit) return hit;
  if (!id) {
    const pageId = await getSetting('FB_PAGE_ID');
    if (!pageId) throw new MetaError('أضف رقم صفحة فيسبوك من قسم الإعدادات', 409);
    try { id = await linkedInstagram(base, pageId, token); }
    catch (e) { throw new MetaError((e as Error).message, 409); }
  }
  const me = await call({ base, token }, id!, { fields: 'id,username,name' });
  const ig = { base, token, id: me.id || id!, name: me.name || me.username || '', username: me.username || '' };
  cache.ig = { key, ctx: ig, at: Date.now() };
  return ig;
}

const ctxOf = (p: MetaPlatform, fbPage?: string) => p === 'facebook' ? fbCtx(fbPage) : igCtx();

export async function status(p: MetaPlatform, fbPage?: string): Promise<MetaStatus> {
  try { const c = await ctxOf(p, fbPage); return { configured: true, name: c.name, username: c.username || null, error: null }; }
  catch (e) { return { configured: false, name: null, username: null, error: (e as Error).message }; }
}

/* ---------- المنشورات ---------- */

// إحصاءات منشور فيسبوك: المشاهدات والوصول (تحتاج read_insights). نجرب المقاييس الجديدة ثم القديمة.
async function fbInsights(c: Ctx, id: string): Promise<{ views: number | null; reach: number | null }> {
  const sets = [['post_media_view', 'post_total_media_view_unique'], ['post_impressions', 'post_impressions_unique']];
  for (const [v, r] of sets) {
    try {
      const j = await call(c, `${id}/insights`, { metric: `${v},${r}` });
      // قد يرجع المقياس بأكثر من فترة (lifetime و day)؛ نعتمد lifetime.
      const get = (n: string) => { const rows = (j.data || []).filter((d: any) => d.name === n); const x = rows.find((d: any) => d.period === 'lifetime') || rows[0]; const val = x?.values?.[0]?.value; return typeof val === 'number' ? val : null; };
      const out = { views: get(v), reach: get(r) };
      if (out.views != null || out.reach != null) return out;
    } catch { /* نجرب المجموعة التالية */ }
  }
  return { views: null, reach: null };
}

async function fbPosts(after?: string, fbPage?: string): Promise<{ posts: MetaPost[]; next: string | null }> {
  const c = await fbCtx(fbPage);
  const fields = 'id,created_time,message,permalink_url,status_type,full_picture,reactions.summary(true).limit(0),comments.summary(true).limit(0),shares';
  const j = await call(c, `${c.id}/posts`, { fields, limit: '20', after });
  const posts: MetaPost[] = await Promise.all((j.data || []).map(async (p: any) => {
    const st = p.status_type || '';
    const ins = await fbInsights(c, p.id);
    return {
      id: p.id, url: p.permalink_url || `https://www.facebook.com/${p.id}`, date: p.created_time || null,
      text: p.message || '', thumb: p.full_picture || null,
      type: /video/.test(st) ? 'video' : /photo/.test(st) ? 'photo' : /link|shared/.test(st) ? 'link' : 'text',
      likes: p.reactions?.summary?.total_count ?? null, comments: p.comments?.summary?.total_count ?? null,
      shares: p.shares?.count ?? 0, saved: null, views: ins.views, reach: ins.reach,
    };
  }));
  return { posts, next: j.paging?.cursors?.after && j.paging?.next ? j.paging.cursors.after : null };
}

async function igPosts(after?: string): Promise<{ posts: MetaPost[]; next: string | null }> {
  const c = await igCtx();
  const fields = 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count,thumbnail_url,media_url';
  const j = await call(c, `${c.id}/media`, { fields, limit: '20', after });
  const posts: MetaPost[] = await Promise.all((j.data || []).map(async (m: any) => {
    const p: MetaPost = {
      id: m.id, url: m.permalink, date: m.timestamp || null, text: m.caption || '',
      thumb: m.thumbnail_url || (m.media_type !== 'VIDEO' ? m.media_url : null) || null,
      type: m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'album' : m.media_type === 'VIDEO' ? 'video' : 'photo',
      likes: m.like_count ?? null, comments: m.comments_count ?? null, shares: null, saved: null, views: null, reach: null,
    };
    // المشاهدات والوصول والحفظ والمشاركة تحتاج instagram_manage_insights.
    try {
      const ins = await call(c, `${m.id}/insights`, { metric: 'views,reach,saved,shares' });
      for (const r of ins.data || []) {
        const val = r.values?.[0]?.value ?? r.total_value?.value;
        if (typeof val !== 'number') continue;
        if (r.name === 'views') p.views = val; else if (r.name === 'reach') p.reach = val;
        else if (r.name === 'saved') p.saved = val; else if (r.name === 'shares') p.shares = val;
      }
    } catch { /* بدون إحصاءات */ }
    return p;
  }));
  return { posts, next: j.paging?.cursors?.after && j.paging?.next ? j.paging.cursors.after : null };
}

export const listPosts = (p: MetaPlatform, after?: string, fbPage?: string) => p === 'facebook' ? fbPosts(after, fbPage) : igPosts(after);

/* ---------- التعليقات ---------- */

const FB_C = 'id,from{id,name},message,created_time,like_count,comment_count,can_comment,is_hidden';
const fbComment = (c: Ctx) => (x: any): MetaComment => ({
  // فيسبوك يخفي اسم المعلّق (from) ما لم يكن للتطبيق وصول متقدم لصلاحية pages_read_user_content.
  id: x.id, author: x.from?.name || 'مستخدم فيسبوك', text: x.message || '', likes: x.like_count || 0,
  publishedAt: x.created_time || null, mine: x.from?.id === c.id, hidden: !!x.is_hidden, anon: !x.from,
});
const IG_C = 'id,text,username,timestamp,like_count,hidden,from{id,username}';
const igComment = (c: Ctx) => (x: any): MetaComment => ({
  id: x.id, author: x.username || x.from?.username || 'مستخدم إنستغرام', text: x.text || '', likes: x.like_count || 0,
  publishedAt: x.timestamp || null, mine: (x.from?.id && x.from.id === c.id) || (!!c.username && x.username === c.username), hidden: !!x.hidden,
});
const byTime = (a: MetaComment, b: MetaComment) => String(a.publishedAt).localeCompare(String(b.publishedAt));

function fbThread(c: Ctx, postId: string, x: any): MetaThread {
  const replies = (x.comments?.data || []).map(fbComment(c)).sort(byTime);
  return { id: x.id, postId, top: fbComment(c)(x), replyCount: x.comment_count ?? replies.length, canReply: x.can_comment !== false, replies, answered: replies.some((r: MetaComment) => r.mine) };
}
function igThread(c: Ctx, postId: string, x: any): MetaThread {
  const replies = (x.replies?.data || []).map(igComment(c)).sort(byTime);
  return { id: x.id, postId, top: igComment(c)(x), replyCount: replies.length, canReply: true, replies, answered: replies.some((r: MetaComment) => r.mine) };
}

// تعليقات منشور واحد (الأحدث أولاً، 20 في الصفحة)، أو أحدث التعليقات على آخر 10 منشورات (بدون post).
export async function listComments(p: MetaPlatform, post?: string, after?: string, fbPage?: string): Promise<{ threads: MetaThread[]; next: string | null; posts?: Record<string, string> }> {
  const c = await ctxOf(p, fbPage);
  if (p === 'facebook') {
    const nested = `${FB_C},comments.limit(25){${FB_C}}`;
    if (post) {
      const j = await call(c, `${post}/comments`, { fields: nested, filter: 'toplevel', order: 'reverse_chronological', limit: '20', after });
      return { threads: (j.data || []).map((x: any) => fbThread(c, post, x)), next: j.paging?.next ? j.paging.cursors?.after || null : null };
    }
    const j = await call(c, `${c.id}/posts`, { fields: `id,message,comments.filter(toplevel).order(reverse_chronological).limit(10){${nested}}`, limit: '10' });
    return latest(j.data || [], x => x.comments?.data || [], (pid, x) => fbThread(c, pid, x), x => x.message);
  }
  const nested = `${IG_C},replies{${IG_C}}`;
  if (post) {
    const j = await call(c, `${post}/comments`, { fields: nested, limit: '20', after });
    const threads = (j.data || []).map((x: any) => igThread(c, post, x));
    threads.sort((a: MetaThread, b: MetaThread) => byTime(b.top, a.top));
    return { threads, next: j.paging?.next ? j.paging.cursors?.after || null : null };
  }
  const j = await call(c, `${c.id}/media`, { fields: `id,caption,comments.limit(10){${nested}}`, limit: '10' });
  return latest(j.data || [], x => x.comments?.data || [], (pid, x) => igThread(c, pid, x), x => x.caption);
}

function latest(items: any[], comments: (x: any) => any[], thread: (postId: string, x: any) => MetaThread, text: (x: any) => string) {
  const threads: MetaThread[] = [], posts: Record<string, string> = {};
  for (const it of items) {
    posts[it.id] = String(text(it) || '').slice(0, 80);
    for (const x of comments(it)) threads.push(thread(it.id, x));
  }
  threads.sort((a, b) => byTime(b.top, a.top));
  return { threads, next: null, posts };
}

export async function listReplies(p: MetaPlatform, parent: string, fbPage?: string): Promise<MetaComment[]> {
  const c = await ctxOf(p, fbPage);
  if (p === 'facebook') {
    const j = await call(c, `${parent}/comments`, { fields: FB_C, limit: '100', order: 'chronological' });
    return (j.data || []).map(fbComment(c)).sort(byTime);
  }
  const j = await call(c, `${parent}/replies`, { fields: IG_C, limit: '100' });
  return (j.data || []).map(igComment(c)).sort(byTime);
}

// الرد باسم الصفحة (pages_manage_engagement) أو حساب إنستغرام (instagram_manage_comments).
export async function reply(p: MetaPlatform, parent: string, text: string, fbPage?: string): Promise<MetaComment> {
  const body = text.trim();
  if (!parent || !body) throw new MetaError('اكتب نص الرد', 400);
  if (body.length > (p === 'instagram' ? 2200 : 8000)) throw new MetaError('الرد أطول من الحد المسموح', 400);
  const c = await ctxOf(p, fbPage);
  const j = await call(c, p === 'facebook' ? `${parent}/comments` : `${parent}/replies`, { message: body }, 'POST');
  return { id: j.id, author: p === 'instagram' ? c.username || c.name : c.name, text: body, likes: 0, publishedAt: new Date().toISOString(), mine: true };
}

// حذف تعليق أو إخفاؤه/إظهاره. فيسبوك: pages_manage_engagement بمفتاح الصفحة؛ إنستغرام: instagram_manage_comments.
// الإخفاء يبقي التعليق ظاهراً لصاحبه وأصدقائه فقط، ويمكن التراجع عنه، بخلاف الحذف.
export async function moderate(p: MetaPlatform, id: string, action: 'delete' | 'hide' | 'unhide', fbPage?: string): Promise<void> {
  if (!id || !/^[\w.-]+$/.test(id)) throw new MetaError('تعليق غير معروف', 400);
  const c = await ctxOf(p, fbPage);
  if (action === 'delete') { await call(c, id, {}, 'DELETE'); return; }
  const hide = action === 'hide' ? 'true' : 'false';
  await call(c, id, p === 'facebook' ? { is_hidden: hide } : { hide }, 'POST');
}

/* ---------- إعادة نشر منشور صفحة الأوقاف على صفحات أخرى ---------- */
// تُنشر مشاركة للمنشور (رابطه) على كل صفحة مختارة بمفتاحها، مع نص اختياري.
export async function sharePost(postUrl: string, pageIds: string[], message: string): Promise<{ id: string; ok: boolean; url?: string; error?: string }[]> {
  if (!/^https:\/\/(www\.)?facebook\.com\//.test(postUrl)) throw new MetaError('رابط المنشور غير صحيح', 400);
  if (!pageIds.length) throw new MetaError('اختر صفحة واحدة على الأقل', 400);
  const base = `https://graph.facebook.com/${V()}`;
  return Promise.all(pageIds.slice(0, 100).map(async id => {
    const token = /^\d+$/.test(id) ? await pageToken(id) : null;
    if (!token) return { id, ok: false, error: 'الصفحة غير مربوطة' };
    try {
      const j = await call({ base, token }, `${id}/feed`, { link: postUrl, message: message.trim() || undefined }, 'POST');
      return { id, ok: true, url: j.id ? `https://www.facebook.com/${j.id}` : undefined };
    } catch (e) { return { id, ok: false, error: (e as Error).message }; }
  }));
}
