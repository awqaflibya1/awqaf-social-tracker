import { adminGuard, authorized } from '@/lib/auth';
import { listComments, listPosts, MetaError, metaStatus, reply } from '@/lib/meta';
import { listPages, refreshPages } from '@/lib/fbpages';
import { canStore } from '@/lib/settings';
import type { MetaNet } from '@/lib/types';

// فيسبوك وإنستغرام.
// GET ?net=facebook|instagram&view=posts|comments|pages[&page=رقم الصفحة] (بمفتاح اللوحة): المنشورات، والتعليقات مع ردودها، وقائمة الصفحات.
// POST (بمفتاح الأدمن): {action:'reply', net, parentId, text, page?} الرد باسم الصفحة أو الحساب، {action:'refresh-pages'} إعادة جلب مفاتيح الصفحات.
const noStore = { 'cache-control': 'no-store' };
const fail = (e: unknown) => {
  const err = e as MetaError;
  return Response.json({ error: err?.message || 'حدث خطأ' }, { status: err instanceof MetaError ? err.status : 500, headers: noStore });
};
const netOf = (v: unknown): MetaNet | null => v === 'facebook' || v === 'instagram' ? v : null;

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401, headers: noStore });
  const q = new URL(req.url).searchParams;
  const net = netOf(q.get('net'));
  if (!net) return Response.json({ error: 'net غير معروف' }, { status: 400, headers: noStore });
  const after = q.get('after') || undefined, page = q.get('page') || undefined;
  try {
    if (q.get('view') === 'pages') return Response.json(await listPages(), { headers: noStore });
    if (q.get('view') === 'comments') return Response.json(await listComments(net, q.get('post') || '', after, page), { headers: noStore });
    const st = await metaStatus();
    if (!st[net]) return Response.json({ posts: [], next: null, ready: false }, { headers: noStore });
    return Response.json({ ...(await listPosts(net, after, page)), ready: true }, { headers: noStore });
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
  const net = netOf(b?.net);
  if (!net || b?.action !== 'reply') return Response.json({ error: 'طلب غير معروف' }, { status: 400, headers: noStore });
  try { return Response.json({ comment: await reply(net, String(b.parentId || ''), String(b.text || ''), b.page ? String(b.page) : undefined) }, { headers: noStore }); }
  catch (e) { return fail(e); }
}
