import { adminGuard, authorized } from '@/lib/auth';
import { listComments, listPosts, MetaError, metaStatus, reply } from '@/lib/meta';
import type { MetaNet } from '@/lib/types';

// فيسبوك وإنستغرام.
// GET ?net=facebook|instagram&view=posts|comments (بمفتاح اللوحة): المنشورات، وتعليقات منشور مع ردودها.
// POST {action:'reply', net, parentId, text} (بمفتاح الأدمن): الرد باسم الصفحة أو الحساب.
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
  const after = q.get('after') || undefined;
  try {
    if (q.get('view') === 'comments') return Response.json(await listComments(net, q.get('post') || '', after), { headers: noStore });
    const st = await metaStatus();
    if (!st[net]) return Response.json({ posts: [], next: null, ready: false }, { headers: noStore });
    return Response.json({ ...(await listPosts(net, after)), ready: true }, { headers: noStore });
  } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  const denied = await adminGuard(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  const net = netOf(b?.net);
  if (!net || b?.action !== 'reply') return Response.json({ error: 'طلب غير معروف' }, { status: 400, headers: noStore });
  try { return Response.json({ comment: await reply(net, String(b.parentId || ''), String(b.text || '')) }, { headers: noStore }); }
  catch (e) { return fail(e); }
}
