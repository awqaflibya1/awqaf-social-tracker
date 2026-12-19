// التحقق من بيانات المنشور قبل جدولته. مشترك بين: موضوع جديد من اللوحة، إكمال مسودة من البوت،
// وزر «انشر الآن» في بوت تليجرام.
import { listPages } from './fbpages';
import { bridgeConf } from './bridge';
import { listChannels } from './tgchannels';
import type { SchedMedia, SchedPlatform, ScheduledPost } from './types';

export const PLATS: SchedPlatform[] = ['telegram', 'facebook', 'youtube', 'instagram', 'x'];
type Built = Pick<ScheduledPost, 'text' | 'platforms' | 'at'> & Partial<Pick<ScheduledPost, 'title' | 'fbPages' | 'fbReel' | 'tgChats' | 'ytPlaylists'>>;

export async function buildPost(b: Record<string, unknown>, media: SchedMedia | undefined): Promise<{ error: string } | { post: Built; now: boolean }> {
  const text = String(b.text || '').trim();
  const platforms = (Array.isArray(b.platforms) ? b.platforms : []).filter((k): k is SchedPlatform => PLATS.includes(k as SchedPlatform));
  const fail = (error: string) => ({ error });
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
    const asked = (Array.isArray(b.fbPages) ? b.fbPages : []).map(x => String(x));
    const chosen = [...new Set(asked)].filter(id => known.has(id));
    if (!chosen.length && main) chosen.push(main);
    if (!chosen.length) return fail('اختر صفحة فيسبوك واحدة على الأقل');
    fbPages = chosen;
  }
  // قنوات تليجرام: من القنوات المسجلة فقط. بدون اختيار = كل القنوات (أو القناة الافتراضية إن لم تُسجل قناة).
  let tgChats: string[] | undefined;
  if (platforms.includes('telegram') && Array.isArray(b.tgChats)) {
    const known = new Set((await listChannels()).map(c => c.id));
    const chosen = [...new Set(b.tgChats.map(x => String(x)))].filter(id => known.has(id));
    if (known.size && !chosen.length) return fail('اختر قناة تليجرام واحدة على الأقل');
    tgChats = chosen.length ? chosen : undefined;
  }
  const title = String(b.title || '').trim().replace(/[<>]/g, '');
  if (platforms.includes('youtube')) {
    if (media?.kind !== 'video') return fail('يوتيوب يحتاج فيديو مرفقاً');
    if (!title) return fail('اكتب عنوان الفيديو ليوتيوب');
    if (title.length > 100) return fail('عنوان يوتيوب لا يتجاوز 100 حرف');
    if (text.length > 5000) return fail('وصف يوتيوب لا يتجاوز 5000 حرف');
  }
  // قوائم التشغيل: أرقام قوائم يوتيوب (PL…) يختارها المستخدم من قوائم القناة.
  const ytPlaylists = platforms.includes('youtube') && Array.isArray(b.ytPlaylists)
    ? [...new Set(b.ytPlaylists.map(x => String(x)))].filter(id => /^[A-Za-z0-9_-]{10,64}$/.test(id)).slice(0, 10) : [];
  if (platforms.includes('telegram') && media && media.size > 50 * 1048576 && !(await bridgeConf()))
    return fail('تليجرام لا يقبل ملفات أكبر من 50 ميغابايت من البوت بدون خادم البوت');
  const now = !b.at;
  const at = now ? new Date() : new Date(String(b.at));
  if (Number.isNaN(+at)) return fail('التاريخ غير صحيح');
  if (!now && +at < Date.now() - 5 * 60_000) return fail('الوقت المختار مضى');
  const fbReel = platforms.includes('facebook') && media?.kind === 'video' && b.fbReel !== false ? true : undefined;
  return { now, post: { text, title: platforms.includes('youtube') ? title : undefined, platforms, fbPages, fbReel, tgChats, ytPlaylists: ytPlaylists.length ? ytPlaylists : undefined, at: at.toISOString() } };
}
