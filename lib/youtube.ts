// يوتيوب: قائمة فيديوهات القناة وتعليقاتها (بمفتاح YOUTUBE_API_KEY)،
// والرد على التعليقات باسم القناة (بربط حساب جوجل عبر OAuth، يُحفظ مشفّراً في الإعدادات).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ACCOUNTS } from './accounts';
import { getSetting, saveInternal } from './settings';
import type { YtComment, YtPlaylist, YtStatus, YtThread, YtVideo } from './types';

const API = 'https://www.googleapis.com/youtube/v3';
const SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
export const CHANNEL_ID = ACCOUNTS.find(a => a.platform === 'youtube')?.channelId || '';

export class YtError extends Error { constructor(msg: string, public status = 502) { super(msg); } }

// رسائل أخطاء جوجل الشائعة بالعربي.
function explain(j: any, fallback: string): string {
  const reason = j?.error?.errors?.[0]?.reason || j?.error?.status || '';
  const map: Record<string, string> = {
    quotaExceeded: 'انتهت حصة يوتيوب اليومية (10,000 وحدة). تتجدد منتصف الليل بتوقيت أمريكا',
    commentsDisabled: 'التعليقات مقفلة على هذا الفيديو',
    keyInvalid: 'مفتاح YouTube API غير صحيح',
    forbidden: 'الحساب المربوط لا يملك صلاحية على هذه القناة',
    insufficientPermissions: 'الربط لا يملك صلاحية الرد. أعد الربط ووافق على كل الصلاحيات',
    uploadLimitExceeded: 'وصلت القناة لحد الرفع اليومي في يوتيوب. حاول غداً',
    youtubeSignupRequired: 'الحساب المربوط لا يملك قناة يوتيوب',
    processingFailure: 'رفض يوتيوب التعليق. جرّب نصاً آخر',
    liveStreamingNotEnabled: 'البث المباشر غير مفعّل في القناة. فعّله من youtube.com/features (قد ينتظر يوتيوب 24 ساعة أول مرة)',
    livePermissionBlocked: 'يوتيوب منع البث المباشر على هذه القناة حالياً. راجع youtube.com/features',
    invalidTransition: 'لا يمكن تغيير حالة البث الآن. تأكد أن OBS يرسل الصورة',
    redundantTransition: 'البث في هذه الحالة أصلاً',
  };
  return map[reason] || j?.error?.message || fallback;
}

export async function yt(path: string, params: Record<string, string | undefined>, init?: RequestInit & { token?: string }) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '') as [string, string][]);
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init?.token) headers.authorization = `Bearer ${init.token}`;
  else {
    const key = await getSetting('YOUTUBE_API_KEY');
    if (!key) throw new YtError('أضف مفتاح YouTube API من قسم الإعدادات', 409);
    q.set('key', key);
  }
  if (init?.body) headers['content-type'] = 'application/json';
  const r = await fetch(`${API}/${path}?${q}`, { ...init, headers, cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new YtError(explain(j, `خطأ من يوتيوب (${r.status})`), r.status === 403 || r.status === 400 ? r.status : 502);
  return j;
}

const num = (v: unknown) => v == null ? null : +v;

// فيديوهات القناة، الأحدث أولاً، 24 في الصفحة. التكلفة: وحدتان من الحصة لكل صفحة.
export async function listVideos(page?: string): Promise<{ videos: YtVideo[]; next: string | null }> {
  const uploads = 'UU' + CHANNEL_ID.slice(2);
  const pl = await yt('playlistItems', { part: 'contentDetails', playlistId: uploads, maxResults: '24', pageToken: page });
  const ids: string[] = (pl.items || []).map((i: any) => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return { videos: [], next: null };
  const v = await yt('videos', { part: 'snippet,statistics,contentDetails', id: ids.join(',') });
  const byId = new Map<string, any>((v.items || []).map((x: any) => [x.id, x]));
  const res = await resolutions(ids);
  const videos: YtVideo[] = ids.map(id => byId.get(id)).filter(Boolean).map((x: any) => ({
    id: x.id,
    title: x.snippet?.title || '',
    publishedAt: x.snippet?.publishedAt || null,
    thumb: x.snippet?.thumbnails?.medium?.url || x.snippet?.thumbnails?.default?.url || null,
    duration: x.contentDetails?.duration || null,
    hd: x.contentDetails?.definition === 'hd', height: res.get(x.id) ?? null,
    views: num(x.statistics?.viewCount), likes: num(x.statistics?.likeCount), comments: num(x.statistics?.commentCount),
  }));
  return { videos, next: pl.nextPageToken || null };
}

// دقة الملف الأصلي (fileDetails) لا يعطيها يوتيوب إلا لصاحب القناة، فتظهر فقط بعد ربط القناة.
async function resolutions(ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!(await getSetting('YOUTUBE_REFRESH_TOKEN'))) return out;
  try {
    const j = await yt('videos', { part: 'fileDetails', id: ids.join(',') }, { token: await accessToken() });
    for (const x of j.items || []) {
      const h = Math.max(0, ...(x.fileDetails?.videoStreams || []).map((s: any) => Math.min(s.heightPixels || 0, s.widthPixels || 0) || s.heightPixels || 0));
      if (h) out.set(x.id, h);
    }
  } catch {}
  return out;
}

const toComment = (c: any): YtComment => ({
  id: c.id,
  author: c.snippet?.authorDisplayName || '',
  avatar: c.snippet?.authorProfileImageUrl || null,
  authorChannelId: c.snippet?.authorChannelId?.value || null,
  text: c.snippet?.textDisplay || c.snippet?.textOriginal || '',
  likes: c.snippet?.likeCount || 0,
  publishedAt: c.snippet?.publishedAt || null,
  fromChannel: c.snippet?.authorChannelId?.value === CHANNEL_ID,
});

// تعليقات فيديو واحد، أو أحدث التعليقات على كل القناة (بدون video). وحدة واحدة لكل صفحة.
export async function listComments(video?: string, page?: string): Promise<{ threads: YtThread[]; next: string | null }> {
  const j = await yt('commentThreads', {
    part: 'snippet,replies', maxResults: '20', order: 'time', textFormat: 'plainText', pageToken: page,
    ...(video ? { videoId: video } : { allThreadsRelatedToChannelId: CHANNEL_ID }),
  });
  const threads: YtThread[] = (j.items || []).map((t: any) => {
    const replies: YtComment[] = (t.replies?.comments || []).map(toComment)
      .sort((a: YtComment, b: YtComment) => String(a.publishedAt).localeCompare(String(b.publishedAt)));
    return {
      id: t.id, videoId: t.snippet?.videoId || '', top: toComment(t.snippet?.topLevelComment),
      replyCount: t.snippet?.totalReplyCount || 0, canReply: t.snippet?.canReply !== false,
      replies, answered: replies.some(r => r.fromChannel),
    };
  });
  return { threads, next: j.nextPageToken || null };
}

// كل الردود على تعليق (إن كانت أكثر مما يأتي مع التعليق).
export async function listReplies(parentId: string): Promise<YtComment[]> {
  const j = await yt('comments', { part: 'snippet', parentId, maxResults: '100', textFormat: 'plainText' });
  return (j.items || []).map(toComment).sort((a: YtComment, b: YtComment) => String(a.publishedAt).localeCompare(String(b.publishedAt)));
}

/* ---------- ربط حساب جوجل (OAuth) ---------- */

const stateKey = () => {
  const s = process.env.SETTINGS_SECRET;
  if (!s) throw new YtError('SETTINGS_SECRET غير مضبوط', 503);
  return createHmac('sha256', s).update('yt-oauth').digest();
};
// state موقّع وصالح 15 دقيقة، حتى لا يستطيع أحد إكمال الربط بدون مفتاح الأدمن.
function signState(redirect: string) {
  const body = Buffer.from(JSON.stringify({ t: Date.now(), r: redirect })).toString('base64url');
  return `${body}.${createHmac('sha256', stateKey()).update(body).digest('base64url')}`;
}
function readState(s: string | null): { r: string } {
  const [body, sig] = String(s || '').split('.');
  const want = body ? createHmac('sha256', stateKey()).update(body).digest('base64url') : '';
  if (!sig || sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) throw new YtError('رابط الربط غير صالح', 400);
  const j = JSON.parse(Buffer.from(body, 'base64url').toString());
  if (Date.now() - j.t > 15 * 60_000) throw new YtError('انتهت صلاحية رابط الربط. ابدأ من جديد', 400);
  return j;
}

async function client() {
  const id = await getSetting('GOOGLE_CLIENT_ID'), secret = await getSetting('GOOGLE_CLIENT_SECRET');
  return id && secret ? { id, secret } : null;
}

export async function authUrl(redirect: string): Promise<string> {
  const c = await client();
  if (!c) throw new YtError('أضف Google Client ID و Client Secret من قسم الإعدادات أولاً', 409);
  const q = new URLSearchParams({
    client_id: c.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'true', state: signState(redirect),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

// يكمل الربط: يبدّل الرمز بمفتاح دائم (refresh token) ويتأكد أن القناة هي قناة الهيئة.
export async function finishAuth(code: string, state: string | null): Promise<{ title: string }> {
  const { r: redirect } = readState(state);
  const c = await client();
  if (!c) throw new YtError('بيانات Google Client غير موجودة', 409);
  const tr = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: c.id, client_secret: c.secret, redirect_uri: redirect, grant_type: 'authorization_code' }),
  });
  const t = await tr.json().catch(() => ({}));
  if (!tr.ok || !t.access_token) throw new YtError(t.error_description || t.error || 'تعذّر إكمال الربط', 400);
  if (!t.refresh_token) throw new YtError('لم يرسل جوجل مفتاحاً دائماً. احذف وصول التطبيق من myaccount.google.com/permissions ثم أعد الربط', 400);
  const me = await yt('channels', { part: 'snippet', mine: 'true' }, { token: t.access_token });
  const ch = me.items?.[0];
  if (!ch) throw new YtError('هذا الحساب لا يملك قناة يوتيوب. اختر حساب القناة (Brand Account) عند الربط', 400);
  if (ch.id !== CHANNEL_ID) throw new YtError(`الحساب المختار مربوط بقناة أخرى (${ch.snippet?.title}). اختر قناة الهيئة عند الربط`, 400);
  await saveInternal({ YOUTUBE_REFRESH_TOKEN: t.refresh_token, YOUTUBE_CONNECTED: JSON.stringify({ title: ch.snippet?.title || '', at: new Date().toISOString() }) });
  token = null;
  return { title: ch.snippet?.title || '' };
}

export async function disconnect() {
  const rt = await getSetting('YOUTUBE_REFRESH_TOKEN');
  if (rt) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(rt)}`, { method: 'POST' }).catch(() => {});
  await saveInternal({ YOUTUBE_REFRESH_TOKEN: null, YOUTUBE_CONNECTED: null });
  token = null;
}

let token: { v: string; exp: number } | null = null;
export async function accessToken(): Promise<string> {
  if (token && token.exp > Date.now() + 60_000) return token.v;
  const c = await client(), rt = await getSetting('YOUTUBE_REFRESH_TOKEN');
  if (!c || !rt) throw new YtError('اربط قناة يوتيوب أولاً (زر «ربط القناة»)', 409);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, refresh_token: rt, grant_type: 'refresh_token' }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    throw new YtError(j.error === 'invalid_grant'
      ? 'انتهى ربط القناة أو أُلغي. أعد الربط (إن تكرر كل أسبوع: انقل تطبيق جوجل من Testing إلى In production)'
      : (j.error_description || 'تعذّر تجديد ربط القناة'), 409);
  }
  token = { v: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return token.v;
}

export async function reply(parentId: string, text: string): Promise<YtComment> {
  const body = text.trim();
  if (!parentId || !body) throw new YtError('اكتب نص الرد', 400);
  if (body.length > 10000) throw new YtError('الرد أطول من الحد المسموح', 400);
  const j = await yt('comments', { part: 'snippet' }, {
    method: 'POST', token: await accessToken(), body: JSON.stringify({ snippet: { parentId, textOriginal: body } }),
  });
  return toComment(j);
}

export async function status(): Promise<YtStatus> {
  const [c, rt, info] = await Promise.all([client(), getSetting('YOUTUBE_REFRESH_TOKEN'), getSetting('YOUTUBE_CONNECTED')]);
  let meta: { title?: string; at?: string } = {};
  try { meta = info ? JSON.parse(info) : {}; } catch {}
  return { apiKey: !!(await getSetting('YOUTUBE_API_KEY')), client: !!c, connected: !!rt, channelTitle: meta.title || null, connectedAt: meta.at || null };
}

/* ---------- رفع فيديو (من قسم جدولة النشر) ---------- */
// رفع قابل للاستئناف (resumable) على أجزاء، يكمل عبر أكثر من دورة للملفات الكبيرة.
// الصلاحية youtube.force-ssl تكفي للرفع، فلا حاجة لإعادة الربط. الحد الافتراضي 100 رفع يومياً.
type UploadMeta = { title: string; description: string; contentType: string; size: number; privacy?: string };

// 1) فتح جلسة رفع، وترجع رابطها (صالح نحو أسبوع، فيُستأنف منه في الدورات التالية).
export async function startUpload(o: UploadMeta): Promise<string> {
  const t = await accessToken();
  const meta = {
    snippet: { title: o.title.slice(0, 100), description: o.description.slice(0, 5000), categoryId: '22', defaultLanguage: 'ar' },
    status: { privacyStatus: o.privacy || 'public', selfDeclaredMadeForKids: false },
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { authorization: `Bearer ${t}`, 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': o.contentType, 'x-upload-content-length': String(o.size) },
    body: JSON.stringify(meta),
  });
  const loc = init.headers.get('location');
  if (!init.ok || !loc) throw new YtError(explain(await init.json().catch(() => ({})), `تعذّر بدء الرفع على يوتيوب (${init.status})`));
  return loc;
}

type Done = { id: string; url: string };
const done = (j: any): Done => ({ id: j.id, url: `https://youtu.be/${j.id}` });
const nextOffset = (r: Response) => { const m = /bytes=0-(\d+)/.exec(r.headers.get('range') || ''); return m ? Number(m[1]) + 1 : 0; };

// 2) إرسال الملف على أجزاء (كل جزء 64 ميغابايت) حتى ينتهي أو يقترب الوقت من حد الدالة.
// يرجع الفيديو عند الاكتمال، أو الموضع الذي وصل إليه لتكمله الدورة التالية. لا حدّ لحجم الملف.
export async function uploadChunks(loc: string, size: number, read: (start: number, end: number) => Promise<ArrayBuffer>, deadline: number): Promise<Done | { offset: number }> {
  const s = await fetch(loc, { method: 'PUT', headers: { 'content-range': `bytes */${size}`, 'content-length': '0' } });
  if (s.status === 200 || s.status === 201) return done(await s.json());
  if (s.status === 404 || s.status === 410) throw new YtError('انتهت جلسة رفع يوتيوب، أعد المحاولة', 410);
  if (s.status !== 308) throw new YtError(explain(await s.json().catch(() => ({})), `تعذّر استئناف الرفع على يوتيوب (${s.status})`));
  let offset = nextOffset(s);
  const CHUNK = 64 * 1024 * 1024; // مضاعف 256 كيلوبايت كما يشترط يوتيوب
  while (offset < size) {
    if (Date.now() > deadline) return { offset };
    const end = Math.min(offset + CHUNK, size) - 1;
    const buf = await read(offset, end);
    const r = await fetch(loc, { method: 'PUT', headers: { 'content-range': `bytes ${offset}-${end}/${size}`, 'content-length': String(buf.byteLength) }, body: buf });
    if (r.status === 200 || r.status === 201) return done(await r.json());
    if (r.status !== 308) throw new YtError(explain(await r.json().catch(() => ({})), `فشل رفع الفيديو على يوتيوب (${r.status})`));
    offset = nextOffset(r);
  }
  return { offset };
}

/* ---------- قوائم التشغيل (اختيار قائمة عند جدولة فيديو، أو إنشاء قائمة جديدة) ---------- */
// تحتاج ربط القناة (OAuth) حتى تظهر القوائم الخاصة وغير المدرجة أيضاً. القراءة وحدة واحدة لكل 50 قائمة،
// والإنشاء أو الإضافة 50 وحدة من حصة اليوم (10,000).
export async function listPlaylists(): Promise<YtPlaylist[]> {
  const t = await accessToken();
  const out: YtPlaylist[] = [];
  let page: string | undefined;
  for (let i = 0; i < 6; i++) {
    const j = await yt('playlists', { part: 'snippet,status,contentDetails', mine: 'true', maxResults: '50', pageToken: page }, { token: t });
    for (const x of j.items || []) out.push(toPlaylist(x));
    page = j.nextPageToken;
    if (!page) break;
  }
  return out.sort((a, b) => a.title.localeCompare(b.title, 'ar'));
}

const toPlaylist = (x: any): YtPlaylist => ({
  id: x.id, title: x.snippet?.title || '', privacy: x.status?.privacyStatus || 'public', count: x.contentDetails?.itemCount ?? 0,
});

export async function createPlaylist(title: string, privacy = 'public'): Promise<YtPlaylist> {
  const name = title.trim().replace(/[<>]/g, '');
  if (!name) throw new YtError('اكتب اسم القائمة', 400);
  if (name.length > 150) throw new YtError('اسم القائمة لا يتجاوز 150 حرفاً', 400);
  const ps = ['public', 'unlisted', 'private'].includes(privacy) ? privacy : 'public';
  const j = await yt('playlists', { part: 'snippet,status' }, {
    method: 'POST', token: await accessToken(),
    body: JSON.stringify({ snippet: { title: name, defaultLanguage: 'ar' }, status: { privacyStatus: ps } }),
  });
  return toPlaylist({ ...j, contentDetails: { itemCount: 0 } });
}

// إضافة فيديو إلى قائمة (بعد اكتمال رفعه).
export async function addToPlaylist(playlistId: string, videoId: string): Promise<void> {
  await yt('playlistItems', { part: 'snippet' }, {
    method: 'POST', token: await accessToken(),
    body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }),
  });
}
