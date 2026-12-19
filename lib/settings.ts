// إعدادات المفاتيح (API keys): تُحفظ مشفّرة (AES-256-GCM) في Vercel Blob الخاص،
// ولا تُرسل كاملة إلى المتصفح أبداً. متغيرات البيئة تبقى احتياطاً إن لم يُحفظ شيء.
import { put, get } from '@vercel/blob';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { hasStore } from './store';
import type { SettingField } from './types';

type Settings = Record<string, string>;

// لإضافة مفتاح جديد: أضف سطراً هنا ثم استخدم getSetting('الاسم') في الكود.
export const FIELDS = [
  { key: 'YOUTUBE_API_KEY', label: 'مفتاح YouTube Data API', hint: 'لعرض عدد مشتركي يوتيوب', secret: true },
  { key: 'FB_PAGE_ID', label: 'رقم صفحة فيسبوك (Page ID)', hint: 'رقم صفحة AwqafLibya', secret: false },
  { key: 'FB_USER_TOKEN', label: 'توكن مستخدم فيسبوك الممدّد (لكل الصفحات)', hint: 'توكن المستخدم من أداة رموز الوصول (ينتهي بعد 60 يوماً). عند الحفظ تجلب اللوحة منه مفاتيح دائمة لكل الصفحات التي يديرها الحساب، للنشر والرد على أي صفحة. يكفي بدل مفتاح الصفحة الرئيسية إن كان رقمها مضبوطاً', secret: true },
  { key: 'FB_PAGE_TOKEN', label: 'مفتاح صفحة فيسبوك (Page Access Token)', hint: 'مفتاح الصفحة طويل الأمد (من me/accounts بمفتاح مستخدم ممدّد). للقراءة: pages_read_engagement و pages_read_user_content و read_insights. للنشر والرد: pages_manage_posts و pages_manage_engagement، وللبث publish_video. ويكفي لإنستغرام المربوط بالصفحة مع instagram_basic و instagram_manage_insights و instagram_content_publish و instagram_manage_comments', secret: true },
  { key: 'IG_USER_ID', label: 'رقم حساب إنستغرام (اختياري)', hint: 'يُكتشف تلقائياً من صفحة فيسبوك المربوطة. اكتبه فقط إن لم يُكتشف', secret: false },
  { key: 'IG_ACCESS_TOKEN', label: 'مفتاح إنستغرام المباشر (اختياري)', hint: 'فقط إن لم يكن الحساب مربوطاً بصفحة فيسبوك: Instagram Login بصلاحيات instagram_business_basic و instagram_business_manage_insights', secret: true },
  { key: 'TELEGRAM_BOT_TOKEN', label: 'مفتاح بوت تليجرام (للنشر)', hint: 'من @BotFather. أضف البوت مشرفاً في القناة بصلاحية نشر الرسائل. إن كان خادم البوت مضبوطاً فالمفتاح يكفي في ملف .env على الخادم', secret: true },
  { key: 'TELEGRAM_CHAT_ID', label: 'قناة تليجرام الافتراضية (اختياري)', hint: 'تُستعمل فقط إن لم تُسجَّل أي قناة. البوت يسجّل تلقائياً كل قناة يُضاف فيها مشرفاً، وتختار منها في الجدولة. افتراضياً @awqaflibya', secret: false },
  { key: 'TELEGRAM_GROUP_ID', label: 'مجموعة بوت تليجرام (اختياري)', hint: 'رقم المجموعة التي فيها البوت (يبدأ بـ -100). اكتب /id في المجموعة ليرد البوت برقمها. البوت ينشر فيها إشعار كل منشور وملخصاً يومياً للمنشورات الجديدة', secret: false },
  { key: 'BOT_BRIDGE_URL', label: 'عنوان خادم البوت (اختياري)', hint: 'لملفات حتى 2 جيجا: عنوان الخادم الذي يشغّل مجلد bot/ مثل https://1-2-3-4.sslip.io. انظر README «بوت تليجرام». إذا ضُبط تمر كل طلبات تليجرام عبره', secret: false },
  { key: 'BOT_BRIDGE_SECRET', label: 'المفتاح المشترك مع خادم البوت', hint: 'نفس قيمة BRIDGE_SECRET في ملف .env على الخادم (نص عشوائي طويل)', secret: true },
  { key: 'X_API_KEY', label: 'X: API Key', hint: 'من developer.x.com (اشتراك مدفوع). التطبيق بصلاحية Read and Write', secret: true },
  { key: 'X_API_SECRET', label: 'X: API Key Secret', hint: 'يأتي مع API Key', secret: true },
  { key: 'X_ACCESS_TOKEN', label: 'X: Access Token', hint: 'لحساب Awqafoflibya، يُنشأ بعد ضبط الصلاحية Read and Write', secret: true },
  { key: 'X_ACCESS_SECRET', label: 'X: Access Token Secret', hint: 'يأتي مع Access Token', secret: true },
  { key: 'GOOGLE_CLIENT_ID', label: 'يوتيوب للرد: Google Client ID', hint: 'من Google Cloud > Credentials > OAuth client (نوع Web application). انظر README', secret: false },
  { key: 'GOOGLE_CLIENT_SECRET', label: 'يوتيوب للرد: Google Client Secret', hint: 'يأتي مع Client ID. بعد الحفظ اضغط «ربط القناة» في قسم يوتيوب', secret: true },
];
// مفاتيح داخلية تكتبها اللوحة بنفسها (مثل ربط يوتيوب)، لا تظهر في الإعدادات ولا تُعدّل منها.
const INTERNAL = ['YOUTUBE_REFRESH_TOKEN', 'YOUTUBE_CONNECTED', 'FB_PAGES', 'YT_LIVE_STREAM_ID', 'LIVE_CURRENT', 'TG_CHANNELS'];
const PATH = 'config/settings.enc';
let cache: Settings | null = null, cacheAt = 0;

const secretKey = () => {
  const s = process.env.SETTINGS_SECRET;
  if (!s) throw new Error('SETTINGS_SECRET غير مضبوط');
  return createHash('sha256').update(s).digest();
};
export function encrypt(obj: Settings): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', secretKey(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return JSON.stringify({ v: 1, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), data: data.toString('base64') });
}
export function decrypt(text: string): Settings {
  const { iv, tag, data } = JSON.parse(text);
  const d = createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8'));
}

export const canStore = () => hasStore() && !!process.env.SETTINGS_SECRET;

export async function loadSettings(fresh = false): Promise<Settings> {
  if (!canStore()) return {};
  if (!fresh && cache && Date.now() - cacheAt < 60_000) return cache;
  try {
    const r = await get(PATH, { access: 'private', useCache: false });
    cache = r?.stream ? decrypt(await new Response(r.stream).text()) : {};
  } catch (e) {
    const err = e as Error;
    if (/not.?found/i.test(String(err?.message || e)) || err?.name === 'BlobNotFoundError') cache = {};
    else throw e;
  }
  cacheAt = Date.now();
  return cache!;
}

export async function saveSettings(patch: Record<string, string | null>, internal = false): Promise<Settings> {
  const cur = { ...(await loadSettings(true)) };
  for (const [k, v] of Object.entries(patch)) {
    if (!FIELDS.some(f => f.key === k) && !(internal && INTERNAL.includes(k))) continue;
    if (v === null || v === '') delete cur[k]; else cur[k] = String(v).trim();
  }
  await put(PATH, encrypt(cur), { access: 'private', contentType: 'application/json', allowOverwrite: true, addRandomSuffix: false });
  cache = cur; cacheAt = Date.now();
  return cur;
}

export async function saveInternal(patch: Record<string, string | null>) {
  if (!canStore()) throw new Error('التخزين غير مفعّل');
  return saveSettings(patch, true);
}

// القيمة المحفوظة في الإعدادات أولاً، ثم متغير البيئة.
export async function getSetting(key: string): Promise<string | null> {
  try { const s = await loadSettings(); if (s[key]) return s[key]; } catch {}
  return process.env[key] || null;
}

const mask = (v: string | undefined, secret: boolean) => !v ? null : secret ? (v.length > 8 ? '••••••' + v.slice(-4) : '••••') : v;
export async function describeSettings(): Promise<SettingField[]> {
  const s: Settings = await loadSettings(true).catch(() => ({}));
  return FIELDS.map(f => ({ key: f.key, label: f.label, hint: f.hint,
    source: s[f.key] ? 'settings' : process.env[f.key] ? 'env' : null,
    preview: mask(s[f.key] || process.env[f.key], f.secret) }));
}
