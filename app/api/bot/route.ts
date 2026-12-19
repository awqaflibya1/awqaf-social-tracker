import { hasStore, latestSnapshot } from '@/lib/store';
import { getSetting } from '@/lib/settings';
import { sameSecret } from '@/lib/bridge';
import { addPost, getPost, listPosts, promoteDraft, removePost, runDue } from '@/lib/schedule';
import { buildPost } from '@/lib/schedInput';
import { channelEvent } from '@/lib/tgchannels';
import { missingFor } from '@/lib/publishers';
import { latestText, postSummary, queueText } from '@/lib/botText';
import type { SchedPlatform } from '@/lib/types';

// طلبات خادم البوت (bot/bridge.mjs) إلى اللوحة، بالمفتاح المشترك BOT_BRIDGE_SECRET.
// ingest: فيديو وصل للبوت ← مسودة في الجدولة. publish: زر «انشر الآن» في المجموعة.
// discard: إلغاء المسودة. queue و latest: نصوص لأوامر البوت /queue و /latest.
export const maxDuration = 300;
const noStore = { 'cache-control': 'no-store' };
const origin = (req: Request) => process.env.VERCEL_PROJECT_PRODUCTION_URL && process.env.VERCEL_ENV === 'production'
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : new URL(req.url).origin;
const BOT_PLATS: SchedPlatform[] = ['telegram', 'facebook', 'youtube', 'instagram'];

export async function POST(req: Request) {
  const secret = await getSetting('BOT_BRIDGE_SECRET');
  if (!secret || !sameSecret(req.headers.get('x-bridge-key'), secret)) {
    await new Promise(r => setTimeout(r, 800));
    return Response.json({ error: 'unauthorized' }, { status: 401, headers: noStore });
  }
  if (!hasStore()) return Response.json({ error: 'التخزين غير مفعّل في اللوحة' }, { status: 409, headers: noStore });
  const b = await req.json().catch(() => ({}));
  const ok = (j: object) => Response.json(j, { headers: noStore });
  const fail = (error: string, status = 400) => Response.json({ error }, { status, headers: noStore });

  if (b.action === 'ingest') {
    const bridgeId = String(b.bridgeId || '');
    if (!/^[a-f0-9]{8,32}$/.test(bridgeId)) return fail('معرّف الملف غير صحيح');
    const caption = String(b.caption || '').trim().slice(0, 4096);
    const name = String(b.name || 'video.mp4').slice(0, 120);
    const title = (caption.split('\n')[0] || name.replace(/\.[a-z0-9]+$/i, '')).replace(/[<>]/g, '').slice(0, 100);
    const post = await addPost({
      text: caption, title, platforms: [], at: new Date().toISOString(), from: String(b.from || '').slice(0, 80) || undefined,
      media: { pathname: `bridge/${bridgeId}`, source: 'bridge', bridgeId, tgFileId: b.fileId ? String(b.fileId) : undefined,
        kind: 'video', contentType: String(b.contentType || 'video/mp4'), name, size: Number(b.size) || 0 },
    }, 'draft');
    const ready = Object.fromEntries(await Promise.all(BOT_PLATS.map(async k => [k, !(await missingFor(k))])));
    return ok({ id: post.id, title, ready });
  }

  if (b.action === 'publish') {
    const d = await getPost(String(b.id));
    if (!d) return fail('المسودة غير موجودة (ربما حُذفت من اللوحة)', 404);
    if (d.status !== 'draft') return ok({ text: postSummary(d) });
    const platforms = (Array.isArray(b.platforms) ? b.platforms : []).filter((k: string) => BOT_PLATS.includes(k as SchedPlatform));
    for (const k of platforms as SchedPlatform[]) { const m = await missingFor(k); if (m) return fail(`${k}: ${m}`); }
    const r = await buildPost({ text: d.text, title: d.title, platforms, fbReel: false }, d.media);
    if ('error' in r) return fail(r.error);
    if (!(await promoteDraft(d.id, r.post))) return fail('تعذّر النشر، حاول مرة أخرى');
    await runDue(origin(req));
    const after = await getPost(d.id);
    return ok({ text: after ? postSummary(after) : 'أُرسل للنشر.' });
  }

  if (b.action === 'discard') {
    const d = await getPost(String(b.id));
    if (!d || d.status !== 'draft') return fail('لا يمكن إلغاء هذا المنشور من البوت');
    await removePost(d.id);
    return ok({ ok: true });
  }

  // البوت أُضيف أو أُزيل كمشرف في قناة (my_chat_member من خادم البوت).
  if (b.action === 'channel') { await channelEvent(b.chat, b.member); return ok({ ok: true }); }

  if (b.action === 'queue') return ok({ text: queueText(await listPosts()) });
  if (b.action === 'latest') return ok({ text: latestText(await latestSnapshot()) });
  return fail('طلب غير معروف');
}
