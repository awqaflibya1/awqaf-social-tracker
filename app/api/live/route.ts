import { adminGuard } from '@/lib/auth';
import { endLive, liveStatus, prepareYoutube, startLive } from '@/lib/live';
import { YtError } from '@/lib/youtube';

// البث المباشر (مفتاح الأدمن فقط، لأن الردود فيها مفاتيح البث).
// GET: الحالة ومفاتيح OBS. POST {action}: prepare | start | end.
const noStore = { 'cache-control': 'no-store' };
const fail = (e: unknown) => {
  const err = e as YtError;
  return Response.json({ error: err?.message || 'حدث خطأ' }, { status: err instanceof YtError ? err.status : 500, headers: noStore });
};

export async function GET(req: Request) {
  const denied = await adminGuard(req);
  if (denied) return denied;
  try { return Response.json(await liveStatus(), { headers: noStore }); } catch (e) { return fail(e); }
}

export async function POST(req: Request) {
  const denied = await adminGuard(req);
  if (denied) return denied;
  const b = await req.json().catch(() => ({}));
  try {
    switch (b?.action) {
      case 'prepare': return Response.json(await prepareYoutube(), { headers: noStore });
      case 'start': return Response.json(await startLive({
        title: String(b.title || ''), description: String(b.description || ''), privacy: String(b.privacy || 'public'),
        platforms: Array.isArray(b.platforms) ? b.platforms.map(String) : [],
      }), { headers: noStore });
      case 'end': return Response.json(await endLive(), { headers: noStore });
      default: return Response.json({ error: 'action غير معروف' }, { status: 400, headers: noStore });
    }
  } catch (e) { return fail(e); }
}
