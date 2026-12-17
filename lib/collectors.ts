import { getSetting } from './settings';
import { pageToken } from './fbpages';
import type { AccountResult, Post } from './types';
const UA = 'Mozilla/5.0 (compatible; AwqafTracker/0.1)';

function parseCount(s: string | null | undefined): number | null {
  if (!s) return null;
  s = String(s).replace(/,/g, '').trim();
  const m = s.match(/^([\d.]+)\s*([KMB])?$/i);
  if (!m) return null;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase()] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}

function stripTags(s: string): string {
  return s.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

export async function collectTelegram(handle: string): Promise<AccountResult> {
  const html = await (await fetch(`https://t.me/s/${handle}`, { headers: { 'user-agent': UA } })).text();
  const subs = html.match(/counter_value">([^<]+)<\/span>\s*<span class="counter_type">subscribers/);
  const parts = html.split('tgme_widget_message_wrap').slice(1);
  const posts: Post[] = [];
  for (const p of parts) {
    const id = (p.match(/data-post="[^"/]+\/(\d+)"/) || [])[1];
    if (!id) continue;
    const views = parseCount((p.match(/tgme_widget_message_views">([^<]+)</) || [])[1]);
    const date = (p.match(/<time datetime="([^"]+)"/) || [])[1] || null;
    const textHtml = (p.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/) || [])[1] || '';
    let type = 'text';
    if (/tgme_widget_message_video_player|tgme_widget_message_roundvideo/.test(p)) type = 'video';
    else if (/tgme_widget_message_grouped/.test(p)) type = 'album';
    else if (/tgme_widget_message_photo_wrap/.test(p)) type = 'photo';
    else if (/tgme_widget_message_document/.test(p)) type = 'file';
    else if (/tgme_widget_message_link_preview/.test(p)) type = 'link';
    posts.push({ id, url: `https://t.me/${handle}/${id}`, date, views, type, text: stripTags(textHtml).slice(0, 200) });
  }
  return { followers: parseCount(subs && subs[1]), followersApprox: true, posts };
}

export async function collectYouTube(channelId: string): Promise<AccountResult & { posts: Post[] }> {
  const out: AccountResult & { posts: Post[] } = { followers: null, totalViews: null, videoCount: null, posts: [] };
  const key = await getSetting('YOUTUBE_API_KEY');
  if (key) {
    const r = await (await fetch(`https://www.googleapis.com/youtube/v3/channels?part=statistics&id=${channelId}&key=${key}`)).json();
    const st = r.items?.[0]?.statistics;
    if (st) { out.followers = +st.subscriberCount; out.totalViews = +st.viewCount; out.videoCount = +st.videoCount; }
  }
  const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { headers: { 'user-agent': UA } })).text();
  for (const e of xml.split('<entry>').slice(1)) {
    const id = (e.match(/<yt:videoId>([^<]+)/) || [])[1] || '';
    const title = stripTags((e.match(/<title>([^<]*)/) || [])[1] || '');
    out.posts.push({
      id, url: `https://www.youtube.com/watch?v=${id}`,
      date: (e.match(/<published>([^<]+)/) || [])[1] || null,
      views: +((e.match(/<media:statistics views="(\d+)"/) || [])[1] || 0),
      likes: +((e.match(/<media:starRating count="(\d+)"/) || [])[1] || 0),
      type: /#shorts|shorts/i.test(title) ? 'short' : classifyTitle(title),
      text: title.slice(0, 200),
    });
  }
  return out;
}

function classifyTitle(t: string): string {
  if (/تلاوة|مسابقة|جائزة|قراءة/.test(t)) return 'recitation';
  if (/تفسير|درس|شرح|محاضرة|خطبة|ندوة/.test(t)) return 'lesson';
  return 'video';
}

export async function collectFacebook(): Promise<AccountResult> {
  const id = await getSetting('FB_PAGE_ID'), token = await pageToken(id);
  if (!id || !token) return { skipped: 'أضف مفتاح فيسبوك من قسم الإعدادات' };
  const v = process.env.FB_GRAPH_VERSION || 'v23.0';
  const base = `https://graph.facebook.com/${v}`;
  const page = await (await fetch(`${base}/${id}?fields=name,followers_count,fan_count&access_token=${token}`)).json();
  if (page.error) return { error: page.error.message };
  const fields = 'id,created_time,message,permalink_url,status_type,reactions.summary(true).limit(0),comments.summary(true).limit(0),shares';
  // المشاهدات والوصول من إحصاءات المنشور (صلاحية read_insights). post_media_view بديل post_impressions الملغى.
  // إن رفضها فيسبوك (صلاحية ناقصة) نعيد الطلب بدونها ونكتفي بالتفاعل.
  const insights = 'insights.metric(post_media_view,post_total_media_view_unique)';
  const list = (f: string) => fetch(`${base}/${id}/posts?fields=${encodeURIComponent(f)}&limit=50&access_token=${token}`).then(r => r.json());
  let res = await list(`${fields},${insights}`);
  if (res.error) res = await list(fields);
  if (res.error) return { error: res.error.message };
  const posts: Post[] = (res.data || []).map((p: any) => {
    const reactions = p.reactions?.summary?.total_count || 0, comments = p.comments?.summary?.total_count || 0, shares = p.shares?.count || 0;
    const st = p.status_type || '';
    const type = /video/.test(st) ? 'video' : /photo/.test(st) ? 'photo' : /link|shared/.test(st) ? 'link' : 'text';
    const metric = (name: string): number | undefined => {
      // قد يرجع المقياس بأكثر من فترة (lifetime و day)؛ نعتمد lifetime.
      const rows = (p.insights?.data || []).filter((r: any) => r.name === name);
      const v = (rows.find((r: any) => r.period === 'lifetime') || rows[0])?.values?.[0]?.value;
      return typeof v === 'number' ? v : undefined;
    };
    const views = metric('post_media_view') ?? null, reach = metric('post_total_media_view_unique');
    return { id: p.id, url: p.permalink_url, date: p.created_time, views, reach, engagement: reactions + comments + shares, reactions, comments, shares, type, text: (p.message || '').slice(0, 200) };
  });
  return { followers: page.followers_count ?? page.fan_count ?? null, posts };
}

// إنستغرام عبر Instagram Graph API. طريقتان:
// 1) الحساب مربوط بصفحة فيسبوك: نستعمل FB_PAGE_TOKEN ونكتشف رقم الحساب من الصفحة.
// 2) غير مربوط: IG_ACCESS_TOKEN (Instagram Login) على graph.instagram.com.
export async function collectInstagram(): Promise<AccountResult> {
  const v = process.env.FB_GRAPH_VERSION || 'v23.0';
  const igToken = await getSetting('IG_ACCESS_TOKEN');
  let base: string, token: string, id = await getSetting('IG_USER_ID');
  if (igToken) {
    base = `https://graph.instagram.com/${v}`; token = igToken; id = id || 'me';
  } else {
    const pageId = await getSetting('FB_PAGE_ID'), mainToken = await pageToken(pageId);
    if (!mainToken) return { skipped: 'أضف مفتاح فيسبوك (المربوط بإنستغرام) أو مفتاح إنستغرام من قسم الإعدادات' };
    base = `https://graph.facebook.com/${v}`; token = mainToken;
    if (!id) {
      if (!pageId) return { skipped: 'أضف رقم صفحة فيسبوك أو رقم حساب إنستغرام من قسم الإعدادات' };
      const pg = await (await fetch(`${base}/${pageId}?fields=instagram_business_account&access_token=${token}`)).json();
      if (pg.error) return { error: pg.error.message };
      id = pg.instagram_business_account?.id;
      if (!id) return { skipped: 'حساب إنستغرام غير مربوط بصفحة فيسبوك. اربطه من إعدادات الصفحة أو أضف مفتاح إنستغرام المباشر' };
    }
  }
  const prof = await (await fetch(`${base}/${id}?fields=followers_count,follows_count,media_count&access_token=${token}`)).json();
  if (prof.error) return { error: prof.error.message };
  const fields = 'id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count';
  const res = await (await fetch(`${base}/${id}/media?fields=${fields}&limit=30&access_token=${token}`)).json();
  if (res.error) return { error: res.error.message };
  const posts: Post[] = await Promise.all((res.data || []).map(async (m: any) => {
    const type = m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'album' : m.media_type === 'VIDEO' ? 'video' : 'photo';
    const likes = m.like_count ?? 0, comments = m.comments_count ?? 0;
    const p: Post = { id: m.id, url: m.permalink, date: m.timestamp, views: null, likes, comments, type, text: (m.caption || '').slice(0, 200) };
    // الإحصاءات (المشاهدات، الوصول، الحفظ، المشاركة) تحتاج صلاحية insights، والألبومات لا تدعمها.
    try {
      const ins = await (await fetch(`${base}/${m.id}/insights?metric=views,reach,saved,shares&access_token=${token}`)).json();
      for (const r of ins.data || []) {
        const val = r.values?.[0]?.value ?? r.total_value?.value;
        if (typeof val !== 'number') continue;
        if (r.name === 'views') p.views = val; else if (r.name === 'reach') p.reach = val;
        else if (r.name === 'saved') p.saved = val; else if (r.name === 'shares') p.shares = val;
      }
    } catch { /* بدون إحصاءات نكتفي بالإعجابات والتعليقات */ }
    p.engagement = likes + comments + (p.saved || 0) + (p.shares || 0);
    return p;
  }));
  return { followers: prof.followers_count ?? null, following: prof.follows_count ?? null, mediaCount: prof.media_count ?? null, posts };
}
