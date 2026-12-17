// صفحات فيسبوك التي يديرها حساب الأدمن.
// FB_USER_TOKEN: توكن المستخدم الممدّد (60 يوماً). منه نجلب me/accounts فنحصل على مفتاح لكل صفحة.
// مفاتيح الصفحات المأخوذة من توكن ممدّد لا تنتهي، فنحفظها مشفّرة (FB_PAGES) وتبقى تعمل حتى بعد انتهاء توكن المستخدم.
// الصفحة الرئيسية (FB_PAGE_ID) تستعمل FB_PAGE_TOKEN إن وُجد، وإلا مفتاحها من القائمة.
import { getSetting, saveInternal } from './settings';
import type { FbPage } from './types';

type StoredPage = FbPage & { token: string };
type Stored = { at: string; pages: StoredPage[] };

const GRAPH_V = () => process.env.FB_GRAPH_VERSION || 'v23.0';

async function stored(): Promise<Stored | null> {
  const s = await getSetting('FB_PAGES');
  if (!s) return null;
  try { return JSON.parse(s) as Stored; } catch { return null; }
}

// يجلب كل الصفحات من توكن المستخدم ويحفظ مفاتيحها. يرجع عددها أو رسالة خطأ.
export async function refreshPages(): Promise<{ count: number; at: string } | { error: string }> {
  const userToken = await getSetting('FB_USER_TOKEN');
  if (!userToken) return { error: 'أضف توكن مستخدم فيسبوك الممدّد من الإعدادات' };
  const pages: StoredPage[] = [];
  let url: string | null = `https://graph.facebook.com/${GRAPH_V()}/me/accounts?${new URLSearchParams({
    fields: 'id,name,username,access_token,picture{url}', limit: '100', access_token: userToken,
  })}`;
  for (let i = 0; url && i < 20; i++) {
    const j: any = await fetch(url, { cache: 'no-store' }).then(r => r.json()).catch(() => ({ error: { message: 'تعذّر الاتصال بفيسبوك' } }));
    if (j.error) return { error: j.error.code === 190 ? 'توكن المستخدم منتهٍ أو غير صحيح. ولّد توكناً ممدّداً جديداً وضعه في الإعدادات' : j.error.message };
    for (const p of j.data || []) if (p.access_token) pages.push({ id: p.id, name: p.name, username: p.username || undefined, picture: p.picture?.data?.url || undefined, token: p.access_token });
    url = j.paging?.next || null;
  }
  if (!pages.length) return { error: 'التوكن لا يصل إلى أي صفحة. تأكد من صلاحية pages_show_list ومن اختيار الصفحات في نافذة الموافقة' };
  const at = new Date().toISOString();
  await saveInternal({ FB_PAGES: JSON.stringify({ at, pages } satisfies Stored) });
  return { count: pages.length, at };
}

export async function mainPageId(): Promise<string | null> {
  return getSetting('FB_PAGE_ID');
}

// مفتاح صفحة معيّنة (أو الرئيسية إن لم تُحدَّد).
export async function pageToken(id?: string | null): Promise<string | null> {
  const main = await mainPageId();
  id = id || main;
  if (!id) return null;
  if (id === main) {
    const t = await getSetting('FB_PAGE_TOKEN');
    if (t) return t;
  }
  return (await stored())?.pages.find(p => p.id === id)?.token || null;
}

// قائمة الصفحات بدون مفاتيح (للواجهة). الرئيسية أولاً.
export async function listPages(): Promise<{ pages: FbPage[]; main: string | null; at: string | null; userToken: boolean }> {
  const [s, main, userToken] = await Promise.all([stored(), mainPageId(), getSetting('FB_USER_TOKEN')]);
  let pages: FbPage[] = (s?.pages || []).map(({ token: _t, ...p }) => p);
  if (main && !pages.some(p => p.id === main) && (await getSetting('FB_PAGE_TOKEN'))) pages.unshift({ id: main, name: 'الصفحة الرئيسية' });
  if (main) pages = [...pages.filter(p => p.id === main), ...pages.filter(p => p.id !== main)];
  return { pages, main, at: s?.at || null, userToken: !!userToken };
}

export async function knownPage(id: string): Promise<boolean> {
  return !!(await pageToken(id));
}
