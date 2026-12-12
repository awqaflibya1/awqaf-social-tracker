import { get } from '@vercel/blob';
import { timingSafeEqual } from 'node:crypto';
import { listPosts } from '@/lib/schedule';
import { signMedia } from '@/lib/publishers';

// رابط مؤقت موقّع للملف المرفق بالمنشور، يسحبه إنستغرام وقت النشر. ينتهي بعد 6 ساعات.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const exp = Number(q.get('exp')), sig = q.get('sig') || '';
  const want = Buffer.from(signMedia(id, exp)), got = Buffer.from(sig);
  if (!exp || exp < Date.now() || want.length !== got.length || !timingSafeEqual(want, got)) return new Response('forbidden', { status: 403 });
  const post = (await listPosts()).find(p => p.id === id);
  if (!post?.media) return new Response('not found', { status: 404 });
  const r = await get(post.media.pathname, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return new Response('not found', { status: 404 });
  return new Response(r.stream, { headers: { 'content-type': post.media.contentType, 'cache-control': 'private, no-store' } });
}
