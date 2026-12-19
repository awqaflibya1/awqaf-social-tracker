// النشر الفعلي على كل منصة. كل دالة ترجع { ok, url?, error?, pending? }.
// pending: معرّف عملية لم تكتمل بعد (مثل معالجة فيديو إنستغرام)، تُستكمل في الدورة التالية.
import { get, head } from '@vercel/blob';
import { createHmac, randomBytes } from 'node:crypto';
import { getSetting } from './settings';
import { listPages, pageToken } from './fbpages';
import { linkedInstagram } from './instagram-link';
import { directMediaUrl } from './media-link';
import { addToPlaylist, startUpload, uploadChunks, YtError } from './youtube';
import { bridge, bridgeConf, bridgeMediaUrl, tgCall } from './bridge';
import { defaultChats, listChannels, syncChannels } from './tgchannels';
import type { PublishResult, SchedPlatform, ScheduledPost } from './types';

const GRAPH_V = () => process.env.FB_GRAPH_VERSION || 'v23.0';

// ما الذي ينقص كل منصة حتى تنشر؟ null = جاهزة.
export async function missingFor(k: SchedPlatform): Promise<string | null> {
  if (k === 'telegram') return (await bridgeConf()) || (await getSetting('TELEGRAM_BOT_TOKEN')) ? null : 'أضف مفتاح بوت تليجرام من الإعدادات';
  if (k === 'facebook') return (await getSetting('FB_PAGE_ID')) && (await pageToken()) ? null : 'أضف رقم صفحة فيسبوك ومفتاحها (أو توكن المستخدم الممدّد) من الإعدادات';
  if (k === 'instagram') return (await getSetting('IG_ACCESS_TOKEN')) || (await pageToken()) ? null : 'يحتاج مفتاح صفحة فيسبوك المربوطة بإنستغرام';
  if (k === 'youtube') {
    if (!(await getSetting('GOOGLE_CLIENT_ID')) || !(await getSetting('GOOGLE_CLIENT_SECRET'))) return 'يحتاج Google Client ID و Secret في الإعدادات';
    return (await getSetting('YOUTUBE_REFRESH_TOKEN')) ? null : 'اربط القناة من قسم يوتيوب (زر «ربط القناة»)';
  }
  const keys = ['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET'];
  for (const key of keys) if (!(await getSetting(key))) return 'يحتاج مفاتيح X API (اشتراك مدفوع)';
  return null;
}

export async function publish(k: SchedPlatform, p: ScheduledPost, origin: string, pending?: string, prev?: PublishResult): Promise<PublishResult> {
  const miss = await missingFor(k);
  if (miss) return { ok: false, error: miss, fatal: true };
  if (k === 'telegram') return telegram(p, origin, pending, prev);
  if (k === 'facebook') return facebook(p, origin, prev);
  if (k === 'instagram') return instagram(p, origin, pending);
  if (k === 'youtube') return youtube(p, pending);
  return x(p);
}

async function mediaBlob(p: ScheduledPost): Promise<Blob> {
  const r = await get(p.media!.pathname, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) throw new Error('الملف المرفق لم يعد موجوداً');
  return new Blob([await new Response(r.stream).arrayBuffer()], { type: p.media!.contentType });
}

// رابط مؤقت موقّع للملف المرفق، لأن إنستغرام يسحب الصورة أو الفيديو من رابط عام.
export function signMedia(id: string, exp: number) {
  return createHmac('sha256', process.env.SETTINGS_SECRET || process.env.ADMIN_KEY || '').update(`${id}.${exp}`).digest('base64url');
}
// الفيديو الذي وصل من بوت تليجرام محفوظ على خادم البوت، فرابطه من هناك.
// غير ذلك: الأفضل رابط Blob مباشر (بلا حدّ حجم من جهتنا)، وإلا فرابط اللوحة الموقّع الذي يمرّر الملف.
const mediaUrl = async (origin: string, p: ScheduledPost) => {
  if (p.media?.source === 'bridge') return bridgeMediaUrl(p.media);
  const direct = await directMediaUrl(p.media!.pathname);
  if (direct) return direct;
  const exp = Date.now() + 6 * 3600_000;
  return `${origin}/api/schedule/media/${p.id}?exp=${exp}&sig=${signMedia(p.id, exp)}`;
};

// متابعة مهمة طويلة على خادم البوت (رفع فيديو كبير). ترجع null إن لم تنتهِ بعد.
type Job = { state: 'running' | 'done' | 'error'; result?: { url?: string; id?: string; pages?: Record<string, { ok: boolean; url?: string; error?: string }> }; error?: string };
async function jobResult(id: string): Promise<PublishResult> {
  const j = await bridge<Job>(`/jobs/${encodeURIComponent(id)}`).catch(e => ({ state: 'error', error: (e as Error).message } as Job));
  if (j.state === 'running') return { ok: false, pending: id };
  if (j.state === 'done') return { ok: true, url: j.result?.url, pages: j.result?.pages };
  return { ok: false, error: j.error || 'فشلت المهمة على خادم البوت' };
}

// ───────── تليجرام: بوت مشرف في القناة ─────────
// ينشر في كل قناة مختارة (الافتراضي: كل القنوات التي البوت مشرف فيها). نتيجة كل قناة تُحفظ في pages،
// فإعادة المحاولة لا تكرر النشر في قناة نجح فيها.
type ChatResult = { ok: boolean; url?: string; error?: string };
const tgUrl = (m: any) => m?.chat?.username ? `https://t.me/${m.chat.username}/${m.message_id}` : undefined;
function tgSummary(chats: string[], pages: Record<string, ChatResult>, names: Record<string, string>): PublishResult {
  const failed = chats.filter(c => !pages[c]?.ok);
  const url = chats.map(c => pages[c]?.url).find(Boolean);
  if (!failed.length) return { ok: true, url, pages };
  const many = chats.length > 1;
  const error = (many ? `فشل في ${failed.length} من ${chats.length} قنوات: ` : '') +
    failed.slice(0, 5).map(c => (many ? `${names[c] || c}: ` : '') + (pages[c]?.error || 'لم يُرسل')).join(' · ');
  return { ok: false, error, url, pages };
}

async function telegram(p: ScheduledPost, origin: string, pending?: string, prev?: PublishResult): Promise<PublishResult> {
  const chats = p.tgChats?.length ? p.tgChats : await defaultChats();
  const names = Object.fromEntries((await listChannels()).map(c => [c.id, c.title]));
  const pages: Record<string, ChatResult> = { ...(prev?.pages || {}) };
  const todo = chats.filter(c => !pages[c]?.ok);
  const text = p.text.trim();
  const viaBridge = !!(await bridgeConf());
  // مع خادم البوت: الملفات ترسل كمهمة في الخلفية (حتى 2 جيجا)، والنتيجة تُقرأ في الدورة التالية.
  if (viaBridge && pending) {
    const j = await jobResult(pending);
    if (j.pending) return { ok: false, pending, pages };
    for (const c of todo) pages[c] = j.pages?.[c] || { ok: j.ok, url: j.url, error: j.error };
    return tgSummary(chats, pages, names);
  }
  if (viaBridge && p.media) {
    const m = p.media;
    const job = await bridge<{ id: string }>('/jobs', {
      type: 'telegram', chats: todo, text, kind: m.kind, name: m.name,
      fileId: m.tgFileId, bridgeId: m.source === 'bridge' ? m.bridgeId : undefined,
      url: m.source === 'bridge' ? undefined : await mediaUrl(origin, p),
    });
    return { ok: false, pending: job.id, pages };
  }
  if (!text && !p.media) return { ok: false, error: 'لا يوجد نص ولا ملف' };
  let file: Blob | null = null;
  // بعد أول رفع يعطينا تليجرام معرّف الملف، فنرسله لبقية القنوات بدون رفع من جديد.
  let fileId: string | undefined = p.media?.tgFileId;
  for (const chat of todo) {
    let res: any;
    try {
      if (p.media) {
        const field = p.media.kind === 'video' ? 'video' : 'photo';
        const captionFits = text.length <= 1024;
        if (fileId) {
          res = await tgCall(p.media.kind === 'video' ? 'sendVideo' : 'sendPhoto', { chat_id: chat, [field]: fileId, ...(text && captionFits ? { caption: text } : {}) });
        } else {
          const token = await getSetting('TELEGRAM_BOT_TOKEN');
          file ||= await mediaBlob(p);
          const fd = new FormData();
          fd.set('chat_id', chat);
          fd.set(field, file, p.media.name);
          if (p.media.kind === 'video') fd.set('supports_streaming', 'true');
          if (text && captionFits) fd.set('caption', text);
          res = await fetch(`https://api.telegram.org/bot${token}/${p.media.kind === 'video' ? 'sendVideo' : 'sendPhoto'}`, { method: 'POST', body: fd }).then(r => r.json());
          const r0 = res.result;
          fileId = r0?.video?.file_id || (Array.isArray(r0?.photo) ? r0.photo[r0.photo.length - 1]?.file_id : undefined);
        }
        const msg = res;
        if (res.ok && text && !captionFits) await tgCall('sendMessage', { chat_id: chat, text });
        res = msg;
      } else {
        res = await tgCall('sendMessage', { chat_id: chat, text });
      }
      pages[chat] = res.ok ? { ok: true, url: tgUrl(res.result) } : { ok: false, error: tgError(res.description) };
    } catch (e) {
      pages[chat] = { ok: false, error: (e as Error).message };
    }
  }
  return tgSummary(chats, pages, names);
}
const tgError = (d = '') =>
  /chat not found/i.test(d) ? 'القناة غير موجودة. تأكد من معرّف القناة في الإعدادات' :
  /not enough rights|administrator|member/i.test(d) ? 'البوت ليس مشرفاً في القناة أو لا يملك صلاحية النشر' :
  /unauthorized/i.test(d) ? 'مفتاح البوت غير صحيح' :
  /too big|too large/i.test(d) ? 'الملف أكبر من حد تليجرام للبوتات (50 ميغابايت بدون خادم البوت، 2 جيجا معه)' : d || 'خطأ من تليجرام';

// فحص اتصال البوت والقناة (يُستدعى من زر "فحص الاتصال").
export async function checkTelegram(): Promise<{ ok: boolean; message: string }> {
  const viaBridge = !!(await bridgeConf());
  if (!viaBridge && !(await getSetting('TELEGRAM_BOT_TOKEN'))) return { ok: false, message: 'أضف مفتاح البوت من الإعدادات أولاً' };
  const group = await getSetting('TELEGRAM_GROUP_ID');
  let me: any;
  try { me = await tgCall('getMe', {}); } catch (e) { return { ok: false, message: (e as Error).message }; }
  if (!me.ok) return { ok: false, message: tgError(me.description) };
  const via = viaBridge ? ' (عبر خادم البوت، ملفات حتى 2 جيجا)' : '';
  const names = Object.fromEntries((await syncChannels()).map(c => [c.id, c.title]));
  const chats = await defaultChats();
  const okc: string[] = [], bad: string[] = [];
  for (const chat of chats) {
    const mem = await tgCall('getChatMember', { chat_id: chat, user_id: me.result.id });
    const st = mem.result;
    if (mem.ok && (st.status === 'creator' || (st.status === 'administrator' && st.can_post_messages !== false))) okc.push(names[chat] || chat);
    else bad.push(`${names[chat] || chat}: ${mem.ok ? 'ليس مشرفاً بصلاحية النشر' : tgError(mem.description)}`);
  }
  let extra = '';
  if (group) {
    const g = await tgCall('getChatMember', { chat_id: group, user_id: me.result.id });
    if (!(g.ok && ['administrator', 'member', 'creator'].includes(g.result.status))) bad.push('ليس في مجموعة البوت المضبوطة، تأكد من رقمها');
    else extra = ' وهو موجود في مجموعة البوت.';
  }
  const head = `البوت @${me.result.username}${via}`;
  if (bad.length) return { ok: false, message: `${head}${okc.length ? ` ينشر في: ${okc.join('، ')}.` : ''} مشاكل: ${bad.join(' · ')}` };
  return { ok: true, message: `${head} مشرف وينشر في: ${okc.join('، ')}.${extra}` };
}

// ───────── فيسبوك: النشر على صفحة أو أكثر بمفتاح كل صفحة (pages_manage_posts) ─────────
// نص فقط → /feed، صورة → /photos، فيديو → /videos. فيسبوك يسحب الملف من الرابط المؤقت الموقّع.
// نتيجة كل صفحة تُحفظ في pages، فإعادة المحاولة لا تكرر النشر على صفحة نجحت.
async function facebookPage(pageId: string, token: string, p: ScheduledPost, origin: string): Promise<{ ok: boolean; url?: string; error?: string; fatal?: boolean }> {
  const base = `https://graph.facebook.com/${GRAPH_V()}`;
  const post = (path: string, params: Record<string, string>) =>
    fetch(`${base}/${path}`, { method: 'POST', body: new URLSearchParams({ ...params, access_token: token }) }).then(r => r.json());
  const text = p.text.trim();
  let res: any;
  if (p.media?.kind === 'video' && p.fbReel) return facebookReel(p, origin, pageId, token, base);
  if (p.media?.kind === 'video') {
    const params: Record<string, string> = { file_url: await mediaUrl(origin, p), description: text };
    if (p.title?.trim()) params.title = p.title.trim();
    res = await post(`${pageId}/videos`, params);
  } else if (p.media) {
    res = await post(`${pageId}/photos`, { url: await mediaUrl(origin, p), caption: text });
  } else {
    if (!text) return { ok: false, error: 'لا يوجد نص ولا ملف', fatal: true };
    res = await post(`${pageId}/feed`, { message: text });
  }
  if (res.error) return { ok: false, error: fbError(res.error), fatal: res.error.code === 200 || res.error.code === 190 };
  const postId: string | undefined = res.post_id || res.id;
  return { ok: true, url: postId ? `https://www.facebook.com/${postId}` : undefined };
}

// ريلز فيسبوك (Reels Publishing API): بدء الرفع، ثم يسحب فيسبوك الملف من الرابط المؤقت، ثم النشر.
// الشروط: فيديو عمودي 9:16، من 3 إلى 90 ثانية. صلاحية pages_manage_posts نفسها.
async function facebookReel(p: ScheduledPost, origin: string, pageId: string, token: string, base: string): Promise<{ ok: boolean; url?: string; error?: string; fatal?: boolean }> {
  const call = (params: Record<string, string>) =>
    fetch(`${base}/${pageId}/video_reels`, { method: 'POST', body: new URLSearchParams({ ...params, access_token: token }) }).then(r => r.json());
  const start = await call({ upload_phase: 'start' });
  if (start.error || !start.video_id) return { ok: false, error: fbError(start.error || {}), fatal: start.error?.code === 200 || start.error?.code === 190 };
  const up = await fetch(`https://rupload.facebook.com/video-upload/${GRAPH_V()}/${start.video_id}`, {
    method: 'POST', headers: { authorization: `OAuth ${token}`, file_url: await mediaUrl(origin, p) },
  }).then(r => r.json()).catch(() => ({ error: { message: 'تعذّر رفع الملف إلى فيسبوك' } }));
  if (up.error || up.success === false) return { ok: false, error: fbError(up.error || { message: up.debug_info?.message }) };
  const fin = await call({ upload_phase: 'finish', video_id: start.video_id, video_state: 'PUBLISHED', description: p.text.trim() });
  if (fin.error || fin.success === false) return { ok: false, error: fbError(fin.error || {}) };
  return { ok: true, url: `https://www.facebook.com/reel/${start.video_id}` };
}

async function facebook(p: ScheduledPost, origin: string, prev?: PublishResult): Promise<PublishResult> {
  const main = (await getSetting('FB_PAGE_ID'))!;
  const ids = p.fbPages?.length ? p.fbPages : [main];
  const names = Object.fromEntries((await listPages()).pages.map(x => [x.id, x.name]));
  const pages: NonNullable<PublishResult['pages']> = { ...(prev?.pages || {}) };
  let allFatal = true;
  for (const id of ids) {
    if (pages[id]?.ok) continue;
    const token = await pageToken(id);
    const r = token ? await facebookPage(id, token, p, origin) : { ok: false, error: 'لا يوجد مفتاح لهذه الصفحة. أعد حفظ توكن المستخدم في الإعدادات', fatal: true };
    pages[id] = { ok: r.ok, url: r.url, error: r.error };
    if (!r.ok && !r.fatal) allFatal = false;
  }
  const failed = ids.filter(id => !pages[id]?.ok);
  const firstUrl = pages[ids.includes(main) ? main : ids[0]]?.url || ids.map(id => pages[id]?.url).find(Boolean);
  if (!failed.length) return { ok: true, url: firstUrl, pages };
  const error = (ids.length > 1 ? `فشل على ${failed.length} من ${ids.length} صفحات: ` : '') +
    failed.slice(0, 5).map(id => (ids.length > 1 ? `${names[id] || id}: ` : '') + pages[id]?.error).join(' · ') + (failed.length > 5 ? ' …' : '');
  return { ok: false, error, url: firstUrl, pages, fatal: allFatal };
}
const fbError = (e: { message?: string; code?: number }) =>
  e.code === 190 ? 'مفتاح الصفحة منتهٍ أو غير صحيح. أعد حفظ توكن المستخدم الممدّد في الإعدادات' :
  e.code === 200 || e.code === 10 ? 'المفتاح لا يملك صلاحية النشر على الصفحة (pages_manage_posts)' : e.message || 'خطأ من فيسبوك';

// ───────── إنستغرام: Graph API (Content Publishing) ─────────
export async function igTarget(): Promise<{ base: string; token: string; id: string }> {
  const v = GRAPH_V();
  const igToken = await getSetting('IG_ACCESS_TOKEN');
  let id = await getSetting('IG_USER_ID');
  if (igToken) return { base: `https://graph.instagram.com/${v}`, token: igToken, id: id || 'me' };
  const token = (await pageToken())!, base = `https://graph.facebook.com/${v}`;
  if (!id) {
    const pageId = await getSetting('FB_PAGE_ID');
    if (!pageId) throw new Error('أضف رقم صفحة فيسبوك من الإعدادات');
    id = await linkedInstagram(base, pageId, token);
  }
  return { base, token, id: id! };
}

async function instagram(p: ScheduledPost, origin: string, pending?: string): Promise<PublishResult> {
  if (!p.media) return { ok: false, error: 'إنستغرام لا يقبل منشوراً بدون صورة أو فيديو', fatal: true };
  if (p.media.kind === 'photo' && p.media.contentType !== 'image/jpeg') return { ok: false, error: 'إنستغرام يقبل الصور بصيغة JPG فقط', fatal: true };
  const { base, token, id } = await igTarget();
  const post = (path: string, params: Record<string, string>) =>
    fetch(`${base}/${path}`, { method: 'POST', body: new URLSearchParams({ ...params, access_token: token }) }).then(r => r.json());

  let container = pending;
  if (!container) {
    const params: Record<string, string> = { caption: p.text.slice(0, 2200) };
    if (p.media.kind === 'video') { params.media_type = 'REELS'; params.video_url = await mediaUrl(origin, p); }
    else params.image_url = await mediaUrl(origin, p);
    const c = await post(`${id}/media`, params);
    if (c.error) return { ok: false, error: c.error.message };
    container = c.id as string;
  }
  // انتظار المعالجة (الفيديو يأخذ وقتاً). إن طال نكمل في الدورة التالية.
  for (let i = 0; i < 8; i++) {
    const s = await (await fetch(`${base}/${container}?fields=status_code,status&access_token=${token}`)).json();
    if (s.error) return { ok: false, error: s.error.message };
    if (s.status_code === 'FINISHED') break;
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED') return { ok: false, error: `فشلت معالجة الملف في إنستغرام: ${s.status || s.status_code}` };
    if (i === 7) return { ok: false, pending: container };
    await new Promise(r => setTimeout(r, 5000));
  }
  const pub = await post(`${id}/media_publish`, { creation_id: container });
  if (pub.error) return { ok: false, error: pub.error.message };
  const info = await (await fetch(`${base}/${pub.id}?fields=permalink&access_token=${token}`)).json().catch(() => ({}));
  return { ok: true, url: info.permalink };
}

// ───────── X (تويتر): API v2 بتوقيع OAuth 1.0a ─────────
const pct = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
async function oauthHeader(method: string, url: string) {
  const [ck, cs, at, as] = await Promise.all(['X_API_KEY', 'X_API_SECRET', 'X_ACCESS_TOKEN', 'X_ACCESS_SECRET'].map(k => getSetting(k)));
  const o: Record<string, string> = {
    oauth_consumer_key: ck!, oauth_nonce: randomBytes(16).toString('hex'), oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)), oauth_token: at!, oauth_version: '1.0',
  };
  const params = Object.keys(o).sort().map(k => `${pct(k)}=${pct(o[k])}`).join('&');
  const base = `${method}&${pct(url)}&${pct(params)}`;
  o.oauth_signature = createHmac('sha1', `${pct(cs!)}&${pct(as!)}`).update(base).digest('base64');
  return 'OAuth ' + Object.keys(o).sort().map(k => `${pct(k)}="${pct(o[k])}"`).join(', ');
}
const xErr = (j: any) => j?.detail || j?.title || j?.errors?.[0]?.message || 'خطأ من X';

async function x(p: ScheduledPost): Promise<PublishResult> {
  const body: { text: string; media?: { media_ids: string[] } } = { text: p.text.trim() };
  if (p.media) {
    if (p.media.kind === 'video') return { ok: false, error: 'رفع الفيديو على X غير مدعوم بعد في اللوحة، انشر النص أو صورة', fatal: true };
    const url = 'https://api.x.com/2/media/upload';
    const fd = new FormData();
    fd.set('media', await mediaBlob(p), p.media.name);
    fd.set('media_category', 'tweet_image');
    const up = await fetch(url, { method: 'POST', headers: { authorization: await oauthHeader('POST', url) }, body: fd });
    const uj = await up.json().catch(() => ({}));
    const mid = uj?.data?.id || uj?.media_id_string;
    if (!up.ok || !mid) return { ok: false, error: xErr(uj) };
    body.media = { media_ids: [String(mid)] };
  }
  if (!body.text && !body.media) return { ok: false, error: 'لا يوجد نص ولا ملف' };
  const url = 'https://api.x.com/2/tweets';
  const r = await fetch(url, { method: 'POST', headers: { authorization: await oauthHeader('POST', url), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.data?.id) return { ok: false, error: xErr(j) };
  return { ok: true, url: `https://x.com/i/web/status/${j.data.id}` };
}

// ───────── يوتيوب: رفع الفيديو بحساب القناة المربوط (OAuth من قسم يوتيوب) ─────────
// بعد اكتمال الرفع يُضاف الفيديو إلى قوائم التشغيل المختارة. فشل الإضافة لا يُفشل النشر (الفيديو نُشر فعلاً)،
// ويظهر كملاحظة على المنشور حتى يُضاف يدوياً.
async function youtube(p: ScheduledPost, pending?: string): Promise<PublishResult> {
  const r = await ytUpload(p, pending);
  const id = r.ok ? /youtu\.be\/([\w-]+)|[?&]v=([\w-]+)/.exec(r.url || '') : null;
  const vid = id?.[1] || id?.[2];
  if (!vid || !p.ytPlaylists?.length) return r;
  const failed: string[] = [];
  for (const pl of p.ytPlaylists) {
    try { await addToPlaylist(pl, vid); } catch (e) { failed.push((e as Error).message); }
  }
  return failed.length ? { ...r, warn: `نُشر الفيديو، لكن تعذّرت إضافته إلى ${failed.length} من قوائم التشغيل: ${failed[0]}` } : r;
}

async function ytUpload(p: ScheduledPost, pending?: string): Promise<PublishResult> {
  if (p.media?.kind !== 'video') return { ok: false, error: 'يوتيوب يحتاج فيديو مرفقاً', fatal: true };
  if (!p.title?.trim()) return { ok: false, error: 'عنوان الفيديو مطلوب ليوتيوب', fatal: true };
  // فيديو على خادم البوت: اللوحة تفتح جلسة الرفع، والخادم يرفع الملف إليها مباشرة.
  if (p.media.source === 'bridge') {
    if (pending) return jobResult(pending);
    try {
      const uploadUrl = await startUpload({ title: p.title.trim(), description: p.text, contentType: p.media.contentType, size: p.media.size });
      const job = await bridge<{ id: string }>('/jobs', { type: 'youtube', uploadUrl, bridgeId: p.media.bridgeId, contentType: p.media.contentType });
      return { ok: false, pending: job.id };
    } catch (e) {
      return { ok: false, error: (e as Error).message, fatal: e instanceof YtError && e.status === 409 };
    }
  }
  const m = p.media;
  const deadline = Date.now() + 200_000; // نترك وقتاً لباقي المنصات ولحفظ النتيجة ضمن 300 ثانية
  const direct = await directMediaUrl(m.pathname);
  const read = async (start: number, end: number) => {
    const headers = { range: `bytes=${start}-${end}` };
    if (direct) {
      const r = await fetch(direct, { headers });
      if (r.status === 206 || (r.status === 200 && start === 0)) return r.arrayBuffer();
    }
    const r = await get(m.pathname, { access: 'private', useCache: false, headers });
    if (!r || !r.stream) throw new Error('الملف المرفق لم يعد موجوداً');
    return new Response(r.stream).arrayBuffer();
  };
  try {
    let loc = pending?.startsWith('yt:') ? pending.slice(3) : '';
    if (!loc) {
      const h = await head(m.pathname).catch(() => null);
      if (!h) return { ok: false, error: 'الملف المرفق لم يعد موجوداً', fatal: true };
      loc = await startUpload({ title: p.title.trim(), description: p.text, contentType: m.contentType, size: h.size });
      m.size = h.size;
    }
    const r = await uploadChunks(loc, m.size, read, deadline);
    if ('id' in r) return { ok: true, url: r.url };
    const pct = Math.floor((r.offset / m.size) * 100);
    return { ok: false, pending: `yt:${loc}`, error: `جارٍ الرفع على يوتيوب (${pct}%)، يكمل تلقائياً` };
  } catch (e) {
    const st = e instanceof YtError ? e.status : 0;
    return { ok: false, error: (e as Error).message, fatal: st === 409 };
  }
}
