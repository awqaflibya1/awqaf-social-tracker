import { adminGuard as guard } from '@/lib/auth';
import { hasStore } from '@/lib/store';
import { addPost, listPosts, removePost, retryPost, runDue } from '@/lib/schedule';
import { checkTelegram, missingFor } from '@/lib/publishers';
import { listPages } from '@/lib/fbpages';
import type { SchedPlatform, ScheduleResponse } from '@/lib/types';

// جدولة المنشورات (للأدمن فقط).
// GET: القائمة وجاهزية كل منصة. POST {action}: create | delete | retry | check-telegram.
export const maxDuration = 300;
const noStore = { 'cache-control': 'no-store' };
const PLATS: SchedPlatform[] = ['telegram', 'facebook', 'youtube', 'instagram', 'x'];
const origin = (req: Request) => process.env.VERCEL_PROJECT_PRODUCTION_URL && process.env.VERCEL_ENV === 'production'
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : new URL(req.url).origin;

async function state(): Promise<ScheduleResponse> {
  const missing = Object.fromEntries(await Promise.all(PLATS.map(async k => [k, await missingFor(k)]))) as ScheduleResponse['missing'];
  const fb = await listPages().catch(() => ({ pages: [], main: null }));
  return { posts: hasStore() ? await listPosts() : [], missing, storage: hasStore(), fbPages: fb.pages, fbMain: fb.main };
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
  if (b.action === 'delete') { if (!(await removePost(String(b.id)))) return fail('لا يمكن حذف هذا المنشور الآن'); }
  else if (b.action === 'retry') { if (!(await retryPost(String(b.id)))) return fail('لا يمكن إعادة المحاولة الآن'); await runDue(origin(req)); }
  else if (b.action === 'create') {
    const text = String(b.text || '').trim();
    const platforms = (Array.isArray(b.platforms) ? b.platforms : []).filter((k: string) => PLATS.includes(k as SchedPlatform)) as SchedPlatform[];
    const media = b.media && typeof b.media.pathname === 'string' && b.media.pathname.startsWith('schedule/media/') ? {
      pathname: b.media.pathname, kind: b.media.kind === 'video' ? 'video' as const : 'photo' as const,
      contentType: String(b.media.contentType || ''), name: String(b.media.name || 'file').slice(0, 120), size: Number(b.media.size) || 0,
    } : undefined;
    if (!platforms.length) return fail('اختر منصة واحدة على الأقل');
    if (!text && !media) return fail('اكتب نصاً أو أرفق ملفاً');
    if (text.length > 4096) return fail('النص أطول من 4096 حرفاً');
    if (platforms.includes('x') && text.length > 280) return fail('نص X لا يتجاوز 280 حرفاً');
    if (platforms.includes('instagram') && !media) return fail('إنستغرام يحتاج صورة أو فيديو');
    // صفحات فيسبوك: من صفحات الحساب فقط، والافتراضي الصفحة الرئيسية.
    let fbPages: string[] | undefined;
    if (platforms.includes('facebook')) {
      const { pages, main } = await listPages();
      const known = new Set(pages.map(p => p.id));
      const asked: string[] = (Array.isArray(b.fbPages) ? b.fbPages : []).map((x: unknown) => String(x));
      const chosen = [...new Set(asked)].filter(id => known.has(id));
      if (!chosen.length && main) chosen.push(main);
      if (!chosen.length) return fail('اختر صفحة فيسبوك واحدة على الأقل');
      fbPages = chosen;
    }
    const title = String(b.title || '').trim().replace(/[<>]/g, '');
    if (platforms.includes('youtube')) {
      if (media?.kind !== 'video') return fail('يوتيوب يحتاج فيديو مرفقاً');
      if (!title) return fail('اكتب عنوان الفيديو ليوتيوب');
      if (title.length > 100) return fail('عنوان يوتيوب لا يتجاوز 100 حرف');
      if (text.length > 5000) return fail('وصف يوتيوب لا يتجاوز 5000 حرف');
    }
    if (platforms.includes('telegram') && media && media.size > 50 * 1048576) return fail('تليجرام لا يقبل ملفات أكبر من 50 ميغابايت من البوت');
    const now = !b.at;
    const at = now ? new Date() : new Date(String(b.at));
    if (Number.isNaN(+at)) return fail('التاريخ غير صحيح');
    if (!now && +at < Date.now() - 5 * 60_000) return fail('الوقت المختار مضى');
    const fbReel = platforms.includes('facebook') && media?.kind === 'video' && b.fbReel !== false ? true : undefined;
    await addPost({ text, title: platforms.includes('youtube') ? title : undefined, platforms, media, fbPages, fbReel, at: at.toISOString() });
    if (now) await runDue(origin(req));
  } else return fail('طلب غير معروف');
  return Response.json(await state(), { headers: noStore });
}
