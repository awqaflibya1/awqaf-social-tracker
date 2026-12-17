// فيسبوك وإنستغرام: المنشورات وتعليقاتها والرد عليها باسم الصفحة أو الحساب.
// القراءة تحتاج FB_PAGE_TOKEN بصلاحيات pages_read_engagement و pages_read_user_content (فيسبوك)
// و instagram_basic و instagram_manage_comments (إنستغرام). الرد يحتاج pages_manage_engagement و instagram_manage_comments.
import { getSetting } from './settings';
import { igTarget } from './publishers';
import { mainPageId, pageToken } from './fbpages';
import type { MetaComment, MetaNet, MetaPost, MetaThread } from './types';

export class MetaError extends Error { constructor(message: string, public status = 400) { super(message); } }

const GRAPH_V = () => process.env.FB_GRAPH_VERSION || 'v23.0';
const PAGE = 20;

async function call(base: string, path: string, token: string, params: Record<string, string> = {}, method = 'GET') {
  const q = new URLSearchParams({ ...params, access_token: token });
  const r = method === 'GET' ? await fetch(`${base}/${path}?${q}`, { cache: 'no-store' }) : await fetch(`${base}/${path}`, { method, body: q });
  const j = await r.json().catch(() => ({}));
  if (j.error) throw new MetaError(metaError(j.error), j.error.code === 190 ? 401 : 400);
  return j;
}
const metaError = (e: { message?: string; code?: number }) =>
  e.code === 190 ? 'مفتاح صفحة فيسبوك منتهي أو غير صحيح. ولّد مفتاحاً جديداً وضعه في الإعدادات' :
  e.code === 10 || e.code === 200 ? `المفتاح لا يملك الصلاحية المطلوبة: ${e.message || ''}` : e.message || 'خطأ من فيسبوك';

// الصفحة المطلوبة (أو الرئيسية). page يجب أن تكون من صفحات الحساب المحفوظة مفاتيحها.
async function fbTarget(page?: string) {
  if (page && !/^\d+$/.test(page)) throw new MetaError('رقم الصفحة غير صحيح');
  const pageId = page || await mainPageId();
  if (!pageId) throw new MetaError('أضف رقم صفحة فيسبوك من قسم الإعدادات', 409);
  const token = await pageToken(pageId);
  if (!token) throw new MetaError(page ? 'لا يوجد مفتاح لهذه الصفحة. أعد حفظ توكن المستخدم الممدّد في الإعدادات' : 'أضف مفتاح صفحة فيسبوك أو توكن المستخدم الممدّد من قسم الإعدادات', 409);
  return { base: `https://graph.facebook.com/${GRAPH_V()}`, token, pageId };
}
async function ig() {
  try { return await igTarget(); } catch (e) { throw new MetaError((e as Error).message, 409); }
}

// هل المفاتيح مضبوطة؟ (للواجهة)
export async function metaStatus() {
  const page = !!(await mainPageId()) && !!(await pageToken());
  return { facebook: page, instagram: page || !!(await getSetting('IG_ACCESS_TOKEN')) };
}

// ───────── المنشورات ─────────
export async function listPosts(net: MetaNet, after?: string, page?: string): Promise<{ posts: MetaPost[]; next: string | null }> {
  if (net === 'facebook') {
    const { base, token, pageId } = await fbTarget(page);
    const fields = 'id,message,created_time,permalink_url,full_picture,reactions.summary(true).limit(0),comments.summary(true).limit(0)';
    const j = await call(base, `${pageId}/posts`, token, { fields, limit: String(PAGE), ...(after ? { after } : {}) });
    return {
      posts: (j.data || []).map((p: any): MetaPost => ({
        id: p.id, text: p.message || '', date: p.created_time || null, url: p.permalink_url || null, thumb: p.full_picture || null,
        likes: p.reactions?.summary?.total_count ?? null, comments: p.comments?.summary?.total_count ?? null,
      })),
      next: j.paging?.next ? j.paging?.cursors?.after || null : null,
    };
  }
  const { base, token, id } = await ig();
  const fields = 'id,caption,media_type,thumbnail_url,media_url,permalink,timestamp,like_count,comments_count';
  const j = await call(base, `${id}/media`, token, { fields, limit: String(PAGE), ...(after ? { after } : {}) });
  return {
    posts: (j.data || []).map((m: any): MetaPost => ({
      id: m.id, text: m.caption || '', date: m.timestamp || null, url: m.permalink || null,
      thumb: m.media_type === 'VIDEO' ? m.thumbnail_url || null : m.media_url || m.thumbnail_url || null,
      likes: m.like_count ?? null, comments: m.comments_count ?? null,
    })),
    next: j.paging?.next ? j.paging?.cursors?.after || null : null,
  };
}

// ───────── التعليقات (لمنشور واحد) مع ردودها ─────────
export async function listComments(net: MetaNet, postId: string, after?: string, page?: string): Promise<{ threads: MetaThread[]; next: string | null }> {
  if (!/^[\w-]+$/.test(postId)) throw new MetaError('رقم المنشور غير صحيح');
  if (net === 'facebook') {
    const { base, token, pageId } = await fbTarget(page);
    const c = 'id,message,created_time,like_count,from{id,name,picture}';
    const j = await call(base, `${postId}/comments`, token, {
      fields: `${c},comment_count,can_comment,comments.limit(25){${c}}`, filter: 'toplevel', order: 'reverse_chronological',
      limit: String(PAGE), ...(after ? { after } : {}),
    });
    const conv = (x: any): MetaComment => ({
      id: x.id, author: x.from?.name || 'مستخدم فيسبوك', avatar: x.from?.picture?.data?.url || null,
      text: x.message || '', likes: x.like_count || 0, date: x.created_time || null, mine: x.from?.id === pageId,
    });
    return {
      threads: (j.data || []).map((x: any): MetaThread => {
        const replies = (x.comments?.data || []).map(conv);
        const top = conv(x);
        return { id: x.id, postId, top, replies, replyCount: x.comment_count ?? replies.length, canReply: x.can_comment !== false, answered: top.mine || replies.some((r: MetaComment) => r.mine) };
      }),
      next: j.paging?.next ? j.paging?.cursors?.after || null : null,
    };
  }
  const { base, token, id } = await ig();
  const me = await call(base, id, token, { fields: 'username' });
  const c = 'id,text,timestamp,like_count,username';
  const j = await call(base, `${postId}/comments`, token, { fields: `${c},replies{${c}}`, limit: String(PAGE), ...(after ? { after } : {}) });
  const conv = (x: any): MetaComment => ({
    id: x.id, author: x.username ? `@${x.username}` : 'مستخدم إنستغرام', avatar: null,
    text: x.text || '', likes: x.like_count || 0, date: x.timestamp || null, mine: !!me.username && x.username === me.username,
  });
  return {
    // إنستغرام يرجع التعليقات الأقدم أولاً؛ نعكسها لتظهر الأحدث في الأعلى.
    threads: (j.data || []).map((x: any): MetaThread => {
      const replies = (x.replies?.data || []).map(conv).reverse();
      const top = conv(x);
      return { id: x.id, postId, top, replies, replyCount: replies.length, canReply: true, answered: top.mine || replies.some((r: MetaComment) => r.mine) };
    }).reverse(),
    next: j.paging?.next ? j.paging?.cursors?.after || null : null,
  };
}

// ───────── الرد على تعليق باسم الصفحة أو الحساب ─────────
export async function reply(net: MetaNet, parentId: string, text: string, page?: string): Promise<MetaComment> {
  text = text.trim();
  if (!text) throw new MetaError('اكتب نص الرد');
  if (!/^[\w-]+$/.test(parentId)) throw new MetaError('رقم التعليق غير صحيح');
  if (net === 'facebook') {
    if (text.length > 8000) throw new MetaError('الرد طويل جداً');
    const { base, token, pageId } = await fbTarget(page);
    const r = await call(base, `${parentId}/comments`, token, { message: text }, 'POST');
    const pg = await call(base, pageId, token, { fields: 'name,picture' }).catch(() => ({}));
    return { id: r.id, author: pg.name || 'الصفحة', avatar: pg.picture?.data?.url || null, text, likes: 0, date: new Date().toISOString(), mine: true };
  }
  if (text.length > 2200) throw new MetaError('رد إنستغرام لا يتجاوز 2200 حرف');
  const { base, token, id } = await ig();
  const r = await call(base, `${parentId}/replies`, token, { message: text }, 'POST');
  const me = await call(base, id, token, { fields: 'username' }).catch(() => ({}));
  return { id: r.id, author: me.username ? `@${me.username}` : 'الحساب', avatar: null, text, likes: 0, date: new Date().toISOString(), mine: true };
}
