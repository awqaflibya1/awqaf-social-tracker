import { runCollection } from '@/lib/run';
import { saveSnapshot, hasStore } from '@/lib/store';
import { authorized } from '@/lib/auth';

// يشغّله Vercel Cron كل يوم 21:00 UTC (23:00 بتوقيت ليبيا)، ويمكن تشغيله يدوياً بمفتاح الدخول.
export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const snap = await runCollection();
  const saved = hasStore() ? (await saveSnapshot(snap), true) : false;
  const summary = Object.fromEntries(Object.entries(snap.accounts).map(([k, v]) => [k, v.error || v.skipped || { followers: v.followers, posts: v.posts?.length }]));
  return Response.json({ ok: true, saved, date: snap.date, summary }, { headers: { 'cache-control': 'no-store' } });
}
