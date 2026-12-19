import { adminGuard as guard } from '@/lib/auth';
import { hasStore } from '@/lib/store';
import { addPost, getPost, listPosts, promoteDraft, removePost, retryPost, runDue } from '@/lib/schedule';
import { buildPost, PLATS } from '@/lib/schedInput';
import { bridgeConf } from '@/lib/bridge';
import { addChannel, removeChannel, syncChannels } from '@/lib/tgchannels';
import { getSetting } from '@/lib/settings';
import { checkTelegram, missingFor } from '@/lib/publishers';
import { listPages } from '@/lib/fbpages';
import { createPlaylist, listPlaylists } from '@/lib/youtube';
import type { ScheduleResponse } from '@/lib/types';

// جدولة المنشورات (للأدمن فقط).
// GET: القائمة وجاهزية كل منصة. POST {action}: create | draft | delete | retry | check-telegram
// | yt-playlists (قوائم تشغيل القناة) | yt-playlist-create {title, privacy} (ترجع {playlists, created}).
export const maxDuration = 300;
const noStore = { 'cache-control': 'no-store' };
const origin = (req: Request) => process.env.VERCEL_PROJECT_PRODUCTION_URL && process.env.VERCEL_ENV === 'production'
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : new URL(req.url).origin;

async function state(): Promise<ScheduleResponse> {
  const missing = Object.fromEntries(await Promise.all(PLATS.map(async k => [k, await missingFor(k)]))) as ScheduleResponse['missing'];
  const fb = await listPages().catch(() => ({ pages: [], main: null }));
  return { posts: hasStore() ? await listPosts() : [], missing, storage: hasStore(), fbPages: fb.pages, fbMain: fb.main,
    bridge: !!(await bridgeConf()), group: !!(await getSetting('TELEGRAM_GROUP_ID')), tgChannels: await syncChannels().catch(() => []) };
}

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  return Response.json(await state(), { headers: noStore });
}

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  if (!hasStore()) return Response.json({ error: 'التخزين غير مفعّل' }, { status: 409, headers: noStore });
  const b = await req.json().catch(() => ({}));
  const fail = (error: string, status = 400) => Response.json({ error }, { status, headers: noStore });

  if (b.action === 'check-telegram') return Response.json(await checkTelegram(), { headers: noStore });
  if (b.action === 'yt-playlists' || b.action === 'yt-playlist-create') {
    try {
      const created = b.action === 'yt-playlist-create' ? await createPlaylist(String(b.title || ''), String(b.privacy || 'public')) : undefined;
      const playlists = await listPlaylists();
      // القائمة الجديدة قد لا تظهر فوراً في قراءة يوتيوب، فنضيفها يدوياً.
      if (created && !playlists.some(x => x.id === created.id)) playlists.unshift(created);
      return Response.json({ playlists, created }, { headers: noStore });
    } catch (e) { return fail((e as Error).message, 409); }
  }
  if (b.action === 'tg-add') { try { await addChannel(String(b.handle || '')); } catch (e) { return fail((e as Error).message); } }
  else if (b.action === 'tg-remove') await removeChannel(String(b.id));
  else if (b.action === 'delete') { if (!(await removePost(String(b.id)))) return fail('لا يمكن حذف هذا المنشور الآن'); }
  else if (b.action === 'retry') { if (!(await retryPost(String(b.id)))) return fail('لا يمكن إعادة المحاولة الآن'); await runDue(origin(req)); }
  else if (b.action === 'create') {
    const media = b.media && typeof b.media.pathname === 'string' && b.media.pathname.startsWith('schedule/media/') ? {
      pathname: b.media.pathname, kind: b.media.kind === 'video' ? 'video' as const : 'photo' as const,
      contentType: String(b.media.contentType || ''), name: String(b.media.name || 'file').slice(0, 120), size: Number(b.media.size) || 0,
    } : undefined;
    const r = await buildPost(b, media);
    if ('error' in r) return fail(r.error);
    await addPost({ ...r.post, media });
    if (r.now) await runDue(origin(req));
  } else if (b.action === 'draft') {
    // إكمال مسودة وصلت من بوت تليجرام: الملف موجود، ويُختار النص والمنصات والوقت.
    const d = await getPost(String(b.id));
    if (!d || d.status !== 'draft') return fail('المسودة غير موجودة أو نُشرت');
    const r = await buildPost(b, d.media);
    if ('error' in r) return fail(r.error);
    if (!(await promoteDraft(d.id, r.post))) return fail('تعذّرت الجدولة، حدّث الصفحة');
    if (r.now) await runDue(origin(req));
  } else return fail('طلب غير معروف');
  return Response.json(await state(), { headers: noStore });
}
