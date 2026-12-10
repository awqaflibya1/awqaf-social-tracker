import { getSetting } from './settings';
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
  const id = await getSetting('FB_PAGE_ID'), token = await getSetting('FB_PAGE_TOKEN');
  if (!id || !token) return { skipped: 'أضف مفتاح فيسبوك من قسم الإعدادات' };
  const v = process.env.FB_GRAPH_VERSION || 'v23.0';
  const base = `https://graph.facebook.com/${v}`;
  const page = await (await fetch(`${base}/${id}?fields=name,followers_count,fan_count&access_token=${token}`)).json();
  if (page.error) return { error: page.error.message };
  const fields = 'id,created_time,message,permalink_url,status_type,reactions.summary(true).limit(0),comments.summary(true).limit(0),shares';
  const res = await (await fetch(`${base}/${id}/posts?fields=${encodeURIComponent(fields)}&limit=50&access_token=${token}`)).json();
  const posts: Post[] = (res.data || []).map((p: any) => {
    const reactions = p.reactions?.summary?.total_count || 0, comments = p.comments?.summary?.total_count || 0, shares = p.shares?.count || 0;
    const st = p.status_type || '';
    const type = /video/.test(st) ? 'video' : /photo/.test(st) ? 'photo' : /link|shared/.test(st) ? 'link' : 'text';
    return { id: p.id, url: p.permalink_url, date: p.created_time, views: null, engagement: reactions + comments + shares, reactions, comments, shares, type, text: (p.message || '').slice(0, 200) };
  });
  return { followers: page.followers_count ?? page.fan_count ?? null, posts };
}
