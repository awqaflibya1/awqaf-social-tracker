import { runCollection } from '@/lib/run';
import { saveSnapshot, hasStore, loadSnapshot } from '@/lib/store';
import { notifyGroup } from '@/lib/bridge';
import { dailyDigest } from '@/lib/botText';
import { authorized } from '@/lib/auth';
import { canStore, getSetting } from '@/lib/settings';
import { refreshPages } from '@/lib/fbpages';

// يشغّله Vercel Cron كل يوم 21:00 UTC (23:00 بتوقيت ليبيا)، ويمكن تشغيله يدوياً بمفتاح الدخول.
export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  // تحديث قائمة صفحات فيسبوك يومياً ما دام توكن المستخدم صالحاً. إن انتهى تبقى المفاتيح المحفوظة تعمل.
  const pages = canStore() && (await getSetting('FB_USER_TOKEN')) ? await refreshPages().catch(e => ({ error: String(e) })) : null;
  const snap = await runCollection();
  const saved = hasStore() ? (await saveSnapshot(snap), true) : false;
  // الملخص اليومي في مجموعة بوت تليجرام: من الجمع اليومي التلقائي فقط، لا من التشغيل اليدوي.
  const fromCron = !!process.env.CRON_SECRET && req.headers.get('authorization') === `Bearer ${process.env.CRON_SECRET}`;
  if (fromCron && saved) {
    const y = new Date(Date.parse(`${snap.date}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
    await notifyGroup(dailyDigest(snap, await loadSnapshot(y))).catch(() => {});
  }
  const summary = Object.fromEntries(Object.entries(snap.accounts).map(([k, v]) => [k, v.error || v.skipped || { followers: v.followers, posts: v.posts?.length }]));
  return Response.json({ ok: true, saved, date: snap.date, summary, pages }, { headers: { 'cache-control': 'no-store' } });
}
