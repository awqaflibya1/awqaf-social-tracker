import { adminGuard, authorized } from '@/lib/auth';
import { listComments, listPosts, listReplies, MetaError, reply, status } from '@/lib/meta';
import type { MetaPlatform } from '@/lib/types';

// فيسبوك وإنستغرام.
// GET ?platform=facebook|instagram&view=posts|comments|replies (بمفتاح اللوحة).
// POST {platform, action: 'reply', parentId, text} (بمفتاح الأدمن).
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
  const page = q.get('page') || undefined;
  try {
    switch (q.get('view')) {
      case 'comments': return Response.json(await listComments(p, q.get('post') || undefined, page), { headers: noStore });
      case 'replies': return Response.json({ replies: await listReplies(p, q.get('parent') || '') }, { headers: noStore });
      default: {
        const st = await status(p);
        if (!st.configured) return Response.json({ posts: [], next: null, status: st }, { headers: noStore });
        return Response.json({ ...(await listPosts(p, page)), status: st }, { headers: noStore });
      }
    }
  } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  const denied = await adminGuard(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  const p = plat(b?.platform);
  if (!p) return Response.json({ error: 'platform غير معروف' }, { status: 400, headers: noStore });
  try {
    if (b?.action === 'reply') return Response.json({ comment: await reply(p, String(b.parentId || ''), String(b.text || '')) }, { headers: noStore });
    return Response.json({ error: 'action غير معروف' }, { status: 400, headers: noStore });
  } catch (e) { return fail(e); }
}
