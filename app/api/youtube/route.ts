import { adminGuard, authorized } from '@/lib/auth';
import { authUrl, disconnect, listComments, listReplies, listVideos, reply, status, YtError } from '@/lib/youtube';

// يوتيوب.
// GET ?view=videos|comments|replies (بمفتاح اللوحة): الفيديوهات، التعليقات (لفيديو أو للقناة كلها)، الردود.
// POST {action} (بمفتاح الأدمن): reply | connect | disconnect.
const noStore = { 'cache-control': 'no-store' };
const fail = (e: unknown) => {
  const err = e as YtError;
  return Response.json({ error: err?.message || 'حدث خطأ' }, { status: err instanceof YtError ? err.status : 500, headers: noStore });
};
const origin = (req: Request) => new URL(req.url).origin;

export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401, headers: noStore });
  const q = new URL(req.url).searchParams;
  const page = q.get('page') || undefined, video = q.get('video') || undefined;
  try {
    switch (q.get('view')) {
      case 'comments': return Response.json(await listComments(video, page), { headers: noStore });
      case 'replies': return Response.json({ replies: await listReplies(q.get('parent') || '') }, { headers: noStore });
      default: {
        const [list, st] = await Promise.all([listVideos(page), status()]);
        return Response.json({ ...list, status: st }, { headers: noStore });
      }
    }
  } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  const denied = await adminGuard(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  try {
    switch (b?.action) {
      case 'reply': return Response.json({ comment: await reply(String(b.parentId || ''), String(b.text || '')) }, { headers: noStore });
      case 'connect': return Response.json({ url: await authUrl(`${origin(req)}/api/youtube/callback`) }, { headers: noStore });
      case 'disconnect': await disconnect(); return Response.json({ status: await status() }, { headers: noStore });
      case 'status': return Response.json({ status: await status() }, { headers: noStore });
      default: return Response.json({ error: 'action غير معروف' }, { status: 400, headers: noStore });
    }
  } catch (e) { return fail(e); }
}
