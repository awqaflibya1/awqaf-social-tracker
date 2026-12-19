// جدولة المنشورات: كل المنشورات في ملف واحد مشفّر الوصول (Blob خاص) schedule/index.json.
// ملف واحد بدل ملف لكل منشور حتى تكون كل دورة فحص عملية قراءة واحدة فقط (حدود Blob المجانية).
// الكتابة تستخدم ifMatch (ETag) حتى لا تنشر دورتان نفس المنشور مرتين.
import { put, get, head, del, BlobPreconditionFailedError } from '@vercel/blob';
import { publish } from './publishers';
import { bridge, notifyGroup } from './bridge';
import { postSummary } from './botText';
import type { PublishResult, SchedPlatform, ScheduledPost } from './types';

const PATH = 'schedule/index.json';
const KEEP_DONE = 150;            // عدد المنشورات المنتهية التي تبقى في السجل
const STALE_MS = 10 * 60_000;     // منشور عالق في "جارٍ النشر" أكثر من 10 دقائق يُعاد
const MAX_TRIES = 3;              // محاولات النشر التلقائي لكل منصة قبل اعتباره فاشلاً

type Index = { posts: ScheduledPost[] };

// الـ ETag من رد التنزيل قد يأتي بصيغة مختلفة (مثلاً W/"..." بعد ضغط الملف في الطريق) فيرفضه ifMatch دائماً.
// لذلك نأخذ الـ ETag الرسمي من head()، ونتأكد أن المحتوى المقروء هو نفس النسخة (وإلا نعيد القراءة).
const norm = (e?: string | null) => String(e || '').replace(/^W\//, '').replace(/"/g, '');
async function read(): Promise<{ data: Index; etag: string | null }> {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await get(PATH, { access: 'private', useCache: false });
      if (!r || r.statusCode !== 200) return { data: { posts: [] }, etag: null };
      const data: Index = JSON.parse(await new Response(r.stream).text());
      const h = await head(PATH);
      if (!r.blob.etag || norm(r.blob.etag) === norm(h.etag)) return { data, etag: h.etag };
      console.warn('schedule etag mismatch', r.blob.etag, h.etag);
      await new Promise(res => setTimeout(res, 300));
    } catch (e) {
      if ((e as Error)?.name === 'BlobNotFoundError') return { data: { posts: [] }, etag: null };
      throw e;
    }
  }
  throw new Error('تعذّر قراءة أحدث نسخة من الجدول، حاول مرة أخرى');
}

// يقرأ الملف، يطبّق التعديل، ويكتب فقط إن لم يغيّره أحد في الأثناء (وإلا يعيد المحاولة).
// إن رجعت fn بالقيمة false لا يُكتب شيء.
export async function mutate<T>(fn: (d: Index) => T | false): Promise<T | false> {
  for (let i = 0; i < 5; i++) {
    const { data, etag } = await read();
    const out = fn(data);
    if (out === false) return false;
    try {
      await put(PATH, JSON.stringify(data), {
        access: 'private', contentType: 'application/json', addRandomSuffix: false,
        allowOverwrite: true, ...(etag ? { ifMatch: etag } : {}),
      });
      return out;
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || (e as Error)?.name === 'BlobPreconditionFailedError') {
        console.warn('schedule write conflict, etag', etag);
        await new Promise(r => setTimeout(r, 200 + Math.random() * 400));
        continue;
      }
      throw e;
    }
  }
  throw new Error('تعذّر حفظ الجدول، حاول مرة أخرى');
}

export async function listPosts(): Promise<ScheduledPost[]> {
  const { data } = await read();
  return data.posts.sort((a, b) => b.at.localeCompare(a.at));
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function addPost(p: Pick<ScheduledPost, 'text' | 'title' | 'platforms' | 'at' | 'media' | 'fbPages' | 'fbReel' | 'from'>, status: 'scheduled' | 'draft' = 'scheduled'): Promise<ScheduledPost> {
  const post: ScheduledPost = { id: newId(), createdAt: new Date().toISOString(), status, results: {}, ...p };
  await mutate(d => { d.posts.push(post); return true; });
  return post;
}

export async function removePost(id: string): Promise<boolean> {
  let media: ScheduledPost['media'];
  const ok = await mutate(d => {
    const p = d.posts.find(x => x.id === id);
    if (!p || p.status === 'sending') return false;
    media = p.media;
    d.posts = d.posts.filter(x => x.id !== id);
    return true;
  });
  if (ok && media) {
    if (media.source === 'bridge') await bridge(`/media/${media.bridgeId}`, undefined, 'DELETE').catch(() => {});
    else await del(media.pathname).catch(() => {});
  }
  return !!ok;
}

// تحويل مسودة (فيديو من بوت تليجرام) إلى منشور مجدول، بالمنصات والوقت والنص المختار.
export async function promoteDraft(id: string, patch: Pick<ScheduledPost, 'platforms' | 'at'> & Partial<Pick<ScheduledPost, 'text' | 'title' | 'fbPages' | 'fbReel' | 'tgChats' | 'ytPlaylists'>>): Promise<ScheduledPost | false> {
  return mutate(d => {
    const p = d.posts.find(x => x.id === id);
    if (!p || p.status !== 'draft') return false;
    Object.assign(p, patch, { status: 'scheduled', results: {} });
    return structuredClone(p);
  });
}

export async function getPost(id: string): Promise<ScheduledPost | undefined> {
  return (await read()).data.posts.find(p => p.id === id);
}

// إعادة المحاولة: المنصات التي فشلت فقط، والآن.
export async function retryPost(id: string): Promise<boolean> {
  return !!(await mutate(d => {
    const p = d.posts.find(x => x.id === id);
    if (!p || p.status === 'sending' || p.status === 'scheduled' || p.status === 'draft') return false;
    for (const k of p.platforms) if (p.results[k] && !p.results[k]!.ok) p.results[k] = { ...p.results[k]!, ok: false, tries: 0, error: undefined };
    p.status = 'scheduled'; p.at = new Date().toISOString();
    return true;
  }));
}

const finished = (p: ScheduledPost) => p.platforms.every(k => p.results[k]?.ok || (p.results[k]?.tries || 0) >= MAX_TRIES);

// دورة الفحص: تنشر كل منشور حان وقته. آمنة لو استُدعيت عدة مرات بنفس الوقت.
export async function runDue(origin: string): Promise<{ due: number; sent: string[] }> {
  const now = Date.now();
  const isDue = (p: ScheduledPost) =>
    (p.status === 'scheduled' && Date.parse(p.at) <= now) ||
    (p.status === 'sending' && now - Date.parse(p.claimedAt || p.at) > STALE_MS);

  // 1) حجز المنشورات المستحقة (status = sending) قبل النشر.
  const claimed = await mutate(d => {
    const due = d.posts.filter(isDue);
    if (!due.length) return false;
    for (const p of due) { p.status = 'sending'; p.claimedAt = new Date().toISOString(); }
    return due.map(p => structuredClone(p));
  });
  if (!claimed) return { due: 0, sent: [] };

  // 2) النشر على كل منصة لم تنجح بعد.
  for (const p of claimed) {
    for (const k of p.platforms) {
      const prev = p.results[k];
      if (prev?.ok || (prev?.tries || 0) >= MAX_TRIES) continue;
      const r = await publish(k as SchedPlatform, p, origin, prev?.pending, prev).catch((e): PublishResult => ({ ok: false, error: String((e as Error)?.message || e) }));
      p.results[k] = { ...r, at: new Date().toISOString(), tries: r.fatal ? MAX_TRIES : r.pending ? (prev?.tries || 0) : (prev?.tries || 0) + (r.ok ? 0 : 1) };
    }
  }

  // 3) حفظ النتائج.
  const finishedNow: ScheduledPost[] = [];
  await mutate(d => {
    finishedNow.length = 0;
    for (const c of claimed) {
      const p = d.posts.find(x => x.id === c.id);
      if (!p) continue;
      p.results = c.results;
      const pending = p.platforms.some(k => p.results[k]?.pending && !p.results[k]?.ok);
      if (pending) { p.status = 'scheduled'; p.at = new Date(Date.now() + 60_000).toISOString(); continue; }
      const oks = p.platforms.filter(k => p.results[k]?.ok).length;
      if (!finished(p)) { p.status = 'scheduled'; p.at = new Date(Date.now() + 5 * 60_000).toISOString(); continue; }
      p.status = oks === p.platforms.length ? 'done' : oks ? 'partial' : 'failed';
      p.doneAt = new Date().toISOString();
      finishedNow.push(structuredClone(p));
    }
    // السجل: أحدث KEEP_DONE منشوراً منتهياً فقط.
    const done = d.posts.filter(p => p.doneAt).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!));
    const drop = new Set(done.slice(KEEP_DONE).map(p => p.id));
    d.posts = d.posts.filter(p => !drop.has(p.id));
    return true;
  });
  // 4) إشعار مجموعة البوت بنتيجة كل منشور انتهى.
  for (const p of finishedNow) await notifyGroup(postSummary(p));
  return { due: claimed.length, sent: claimed.map(p => p.id) };
}
