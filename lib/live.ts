// البث المباشر: اللوحة تنشئ البث في يوتيوب وفيسبوك وتعرض عنوان السيرفر والمفتاح لكل منصة.
// الفيديو نفسه لا يمر باللوحة: OBS يرسله مباشرة إلى المنصتين (يوتيوب من إعداد البث الأساسي،
// وفيسبوك من إضافة Multiple RTMP Outputs). انظر README «البث المباشر».
import { getSetting, saveInternal } from './settings';
import { pageToken } from './fbpages';
import { accessToken, yt, YtError } from './youtube';
import type { LiveCurrent, LiveResponse, LiveYtStream } from './types';

const GRAPH = () => `https://graph.facebook.com/${process.env.FB_GRAPH_VERSION || 'v23.0'}`;

/* ---------- يوتيوب ---------- */

// مفتاح بث يوتيوب ثابت (isReusable): يُنشأ مرة واحدة ويُحفظ رقمه، فيُكتب في OBS مرة واحدة فقط.
async function ytStream(create: boolean): Promise<LiveYtStream | null> {
  const token = await accessToken();
  const id = await getSetting('YT_LIVE_STREAM_ID');
  let s: any = null;
  if (id) s = (await yt('liveStreams', { part: 'snippet,cdn,status', id }, { token })).items?.[0] || null;
  if (!s && create) {
    s = await yt('liveStreams', { part: 'snippet,cdn,status,contentDetails' }, {
      method: 'POST', token, body: JSON.stringify({
        snippet: { title: 'OBS · اللوحة الإعلامية' },
        cdn: { ingestionType: 'rtmp', resolution: 'variable', frameRate: 'variable' },
        contentDetails: { isReusable: true },
      }),
    });
    await saveInternal({ YT_LIVE_STREAM_ID: s.id });
  }
  if (!s) return null;
  const ing = s.cdn?.ingestionInfo || {};
  return {
    id: s.id, server: ing.ingestionAddress || 'rtmp://a.rtmp.youtube.com/live2', key: ing.streamName || '',
    receiving: s.status?.streamStatus === 'active', health: s.status?.healthStatus?.status || null,
  };
}

async function ytStart(o: { title: string; description: string; privacy: string }) {
  const token = await accessToken();
  const stream = (await ytStream(true))!;
  const b = await yt('liveBroadcasts', { part: 'snippet,status,contentDetails' }, {
    method: 'POST', token, body: JSON.stringify({
      snippet: { title: o.title.slice(0, 100), description: o.description.slice(0, 5000), scheduledStartTime: new Date().toISOString() },
      status: { privacyStatus: o.privacy, selfDeclaredMadeForKids: false },
      // يبدأ تلقائياً عند وصول الصورة من OBS، وينتهي تلقائياً عند إيقافها.
      contentDetails: { enableAutoStart: true, enableAutoStop: true, enableDvr: true, latencyPreference: 'normal', monitorStream: { enableMonitorStream: false } },
    }),
  });
  await yt('liveBroadcasts/bind', { id: b.id, part: 'id,contentDetails', streamId: stream.id }, { method: 'POST', token });
  return { id: b.id as string, url: `https://youtu.be/${b.id}` };
}

async function ytState(id: string): Promise<string | null> {
  const j = await yt('liveBroadcasts', { part: 'status', id }, { token: await accessToken() });
  return j.items?.[0]?.status?.lifeCycleStatus || null;
}

async function ytEnd(id: string) {
  const token = await accessToken();
  const st = await ytState(id).catch(() => null);
  if (st === 'live' || st === 'liveStarting' || st === 'testing') {
    await yt('liveBroadcasts/transition', { broadcastStatus: 'complete', id, part: 'status' }, { method: 'POST', token });
  } else if (st && st !== 'complete' && st !== 'revoked') {
    // لم يبدأ أصلاً: نحذفه حتى لا يبقى بثاً معلّقاً في القناة.
    await yt('liveBroadcasts', { id }, { method: 'DELETE', token }).catch(() => {});
  }
}

/* ---------- فيسبوك ---------- */

const FB_MISSING = 'أضف رقم صفحة فيسبوك، ومعه توكن المستخدم الممدّد أو مفتاح الصفحة، من الإعدادات';
async function fbCreds() {
  // مفتاح الصفحة الرئيسية: FB_PAGE_TOKEN إن وُجد، وإلا المحفوظ من توكن المستخدم (مثل الجدولة والتعليقات).
  const [page, token] = await Promise.all([getSetting('FB_PAGE_ID'), pageToken()]);
  if (!page || !token) throw new YtError(FB_MISSING, 409);
  return { page, token };
}

async function fb(path: string, token: string, body?: Record<string, string>) {
  const url = `${GRAPH()}/${path}${body ? '' : `${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`}`;
  const r = await fetch(url, body ? { method: 'POST', body: new URLSearchParams({ ...body, access_token: token }) } : { cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    const msg = e.code === 200 || e.code === 10 || /permission/i.test(e.message || '')
      ? 'مفتاح صفحة فيسبوك لا يملك صلاحية البث. أنشئ مفتاحاً جديداً بصلاحية publish_video (مع pages_manage_posts) واحفظه في الإعدادات'
      : e.code === 190 ? 'مفتاح صفحة فيسبوك منتهي أو غير صالح. أنشئ مفتاحاً جديداً من الإعدادات'
      : e.message || `خطأ من فيسبوك (${r.status})`;
    throw new YtError(msg, 400);
  }
  return j;
}

// رابط RTMPS من فيسبوك: rtmps://live-api-s.facebook.com:443/rtmp/<المفتاح>
const splitUrl = (u: string) => {
  const i = u.indexOf('/rtmp/');
  return i < 0 ? { server: u, key: '' } : { server: u.slice(0, i + 6), key: u.slice(i + 6) };
};

async function fbStart(o: { title: string; description: string }) {
  const { page, token } = await fbCreds();
  const j = await fb(`${page}/live_videos`, token, { status: 'LIVE_NOW', title: o.title.slice(0, 255), description: o.description.slice(0, 5000) });
  const info = await fb(`${j.id}?fields=secure_stream_url,permalink_url`, token).catch(() => ({}));
  const { server, key } = splitUrl(j.secure_stream_url || info.secure_stream_url || '');
  const link = info.permalink_url ? `https://www.facebook.com${String(info.permalink_url).replace(/^https?:\/\/[^/]+/, '')}` : null;
  return { id: j.id as string, server, key, url: link };
}

async function fbState(id: string): Promise<string | null> {
  const { token } = await fbCreds();
  return (await fb(`${id}?fields=status`, token)).status || null;
}

async function fbEnd(id: string) {
  const { token } = await fbCreds();
  const st = await fbState(id).catch(() => null);
  if (st === 'LIVE') await fb(id, token, { end_live_video: 'true' });
  else if (st && !['VOD', 'LIVE_STOPPED', 'PROCESSING'].includes(st)) await fetch(`${GRAPH()}/${id}?access_token=${encodeURIComponent(token)}`, { method: 'DELETE' }).catch(() => {});
}

/* ---------- الجلسة الحالية ---------- */

async function current(): Promise<LiveCurrent | null> {
  const s = await getSetting('LIVE_CURRENT');
  try { return s ? JSON.parse(s) : null; } catch { return null; }
}
const saveCurrent = (c: LiveCurrent | null) => saveInternal({ LIVE_CURRENT: c ? JSON.stringify(c) : null });
const msg = (e: unknown) => (e as Error)?.message || 'حدث خطأ';

export async function liveStatus(): Promise<LiveResponse> {
  const [ytLinked, fbPage, fbToken] = await Promise.all([getSetting('YOUTUBE_REFRESH_TOKEN'), getSetting('FB_PAGE_ID'), pageToken()]);
  let stream: LiveYtStream | null = null, ytError: string | null = null;
  if (ytLinked) { try { stream = await ytStream(false); } catch (e) { ytError = msg(e); } }
  const cur = await current();
  if (cur?.youtube?.id) cur.youtube.state = await ytState(cur.youtube.id).catch(() => cur.youtube!.state ?? null);
  if (cur?.facebook?.id) cur.facebook.state = await fbState(cur.facebook.id).catch(() => cur.facebook!.state ?? null);
  return {
    youtube: { ready: !!ytLinked, error: ytLinked ? ytError : 'اربط قناة يوتيوب من قسم يوتيوب أولاً (زر «ربط القناة»)' },
    facebook: { ready: !!(fbPage && fbToken), error: fbPage && fbToken ? null : FB_MISSING },
    stream, current: cur,
  };
}

// مفتاح يوتيوب الثابت: يُنشأ عند أول طلب حتى يُكتب في OBS قبل أول بث.
export async function prepareYoutube() { await ytStream(true); return liveStatus(); }

export async function startLive(o: { title: string; description: string; privacy: string; platforms: string[] }): Promise<LiveResponse> {
  const title = o.title.trim();
  if (!title) throw new YtError('اكتب عنوان البث', 400);
  if (!o.platforms.length) throw new YtError('اختر منصة واحدة على الأقل', 400);
  const old = await current();
  if (old && (old.youtube?.id || old.facebook?.id)) throw new YtError('يوجد بث مفتوح. أنهِه أولاً', 409);
  const privacy = ['public', 'unlisted', 'private'].includes(o.privacy) ? o.privacy : 'public';
  const args = { title, description: o.description.trim(), privacy };
  const [y, f] = await Promise.allSettled([
    o.platforms.includes('youtube') ? ytStart(args) : Promise.resolve(null),
    o.platforms.includes('facebook') ? fbStart(args) : Promise.resolve(null),
  ]);
  const c: LiveCurrent = { title, startedAt: new Date().toISOString() };
  if (o.platforms.includes('youtube')) c.youtube = y.status === 'fulfilled' && y.value ? { ...y.value, state: 'ready' } : { error: msg((y as PromiseRejectedResult).reason) };
  if (o.platforms.includes('facebook')) c.facebook = f.status === 'fulfilled' && f.value ? { ...f.value, state: 'UNPUBLISHED' } : { error: msg((f as PromiseRejectedResult).reason) };
  // إن فشلت المنصتان لا نحفظ شيئاً، ونعرض السبب.
  if (!c.youtube?.id && !c.facebook?.id) throw new YtError([c.youtube?.error, c.facebook?.error].filter(Boolean).join(' · '), 400);
  await saveCurrent(c);
  return liveStatus();
}

export async function endLive(): Promise<LiveResponse> {
  const c = await current();
  const errs: string[] = [];
  if (c?.youtube?.id) await ytEnd(c.youtube.id).catch(e => errs.push(`يوتيوب: ${msg(e)}`));
  if (c?.facebook?.id) await fbEnd(c.facebook.id).catch(e => errs.push(`فيسبوك: ${msg(e)}`));
  await saveCurrent(null);
  const s = await liveStatus();
  return errs.length ? { ...s, warning: `أُغلق البث في اللوحة، لكن: ${errs.join(' · ')}. أنهِه يدوياً من المنصة إن بقي ظاهراً` } : s;
}
