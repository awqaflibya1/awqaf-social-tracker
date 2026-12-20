import { adminGuard, authorized } from '@/lib/auth';
import { listComments, listPosts, listReplies, MetaError, moderate, reply, sharePost, status } from '@/lib/meta';
import { listPages, refreshPages } from '@/lib/fbpages';
import { canStore } from '@/lib/settings';
import type { MetaPlatform } from '@/lib/types';

// فيسبوك وإنستغرام.
// GET ?platform=facebook|instagram&view=posts|comments|replies|pages[&fbPage=رقم صفحة فيسبوك] (بمفتاح اللوحة).
// POST (بمفتاح الأدمن): {platform, action: 'reply', parentId, text, fbPage?} | {platform, action: 'delete'|'hide'|'unhide', id} حذف تعليق أو إخفاؤه | {action: 'share', url, pages, text} إعادة نشر منشور على صفحات أخرى | {action: 'refresh-pages'} إعادة جلب مفاتيح الصفحات.
const noStore = { 'cache-control': 'no-store' };
const fail = (e: unknown) => {
  const err = e as MetaError;
  return Response.json({ error: err?.message || 'حدث خطأ' }, { status: err instanceof MetaError ? err.status : 500, headers: noStore });
};
const plat = (v: unknown): MetaPlatform | null => v === 'facebook' || v === 'instagram' ? v : null;

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401, headers: noStore });
  const q = new URL(req.url).searchParams;
  const p = plat(q.get('platform'));
  if (!p) return Response.json({ error: 'platform غير معروف' }, { status: 400, headers: noStore });
  const page = q.get('page') || undefined, fbPage = p === 'facebook' ? q.get('fbPage') || undefined : undefined;
  try {
    switch (q.get('view')) {
      case 'pages': return Response.json(await listPages(), { headers: noStore });
      case 'comments': return Response.json(await listComments(p, q.get('post') || undefined, page, fbPage), { headers: noStore });
      case 'replies': return Response.json({ replies: await listReplies(p, q.get('parent') || '', fbPage) }, { headers: noStore });
      default: {
        const st = await status(p, fbPage);
        if (!st.configured) return Response.json({ posts: [], next: null, status: st }, { headers: noStore });
        return Response.json({ ...(await listPosts(p, page, fbPage)), status: st }, { headers: noStore });
      }
    }
  } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  const denied = await adminGuard(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  if (b?.action === 'refresh-pages') {
    if (!canStore()) return Response.json({ error: 'التخزين غير مفعّل' }, { status: 409, headers: noStore });
    const r = await refreshPages();
    if ('error' in r) return Response.json(r, { status: 400, headers: noStore });
    return Response.json({ ...r, ...(await listPages()) }, { headers: noStore });
  }
  const p = plat(b?.platform);
  if (!p) return Response.json({ error: 'platform غير معروف' }, { status: 400, headers: noStore });
  try {
    if (b?.action === 'share') {
      const ids = (Array.isArray(b.pages) ? b.pages : []).map(String);
      return Response.json({ results: await sharePost(String(b.url || ''), ids, String(b.text || '')) }, { headers: noStore });
    }
    if (b?.action === 'delete' || b?.action === 'hide' || b?.action === 'unhide') {
      await moderate(p, String(b.id || ''), b.action, p === 'facebook' && b.fbPage ? String(b.fbPage) : undefined);
      return Response.json({ ok: true }, { headers: noStore });
    }
    if (b?.action === 'reply') return Response.json({ comment: await reply(p, String(b.parentId || ''), String(b.text || ''), p === 'facebook' && b.fbPage ? String(b.fbPage) : undefined) }, { headers: noStore });
    return Response.json({ error: 'action غير معروف' }, { status: 400, headers: noStore });
  } catch (e) { return fail(e); }
}
