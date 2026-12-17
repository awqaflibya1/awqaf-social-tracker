// الربط مع خادم البوت (bot/ في المستودع): خادم Telegram Local Bot API + خدمة صغيرة (bridge)
// تشتغل على خادم دائم. سبب وجوده: بوت تليجرام العادي لا يستقبل ملفات أكبر من 20 ميغابايت
// ولا يرسل أكبر من 50، والخادم المحلي يرفع الحد إلى 2 جيجا. والفيديو الكبير يبقى على ذلك الخادم
// (تخزين Vercel المجاني 1 جيجا فقط)، ومنه تسحبه المنصات برابط موقّع مؤقت.
//
// إن كان BOT_BRIDGE_URL مضبوطاً تمر كل طلبات تليجرام عبر الخادم، لأن البوت بعد نقله للخادم المحلي
// لا يعمل على خادم تليجرام العام. وإن لم يكن مضبوطاً يبقى النشر عبر api.telegram.org كما كان.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSetting } from './settings';
import type { SchedMedia } from './types';

export async function bridgeConf(): Promise<{ url: string; secret: string } | null> {
  const url = await getSetting('BOT_BRIDGE_URL'), secret = await getSetting('BOT_BRIDGE_SECRET');
  return url && secret ? { url: url.replace(/\/+$/, ''), secret } : null;
}

export const signBridge = (secret: string, id: string, exp: number) =>
  createHmac('sha256', secret).update(`${id}.${exp}`).digest('base64url');

export function sameSecret(a: string | null, b: string | null) {
  if (!a || !b) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// طلب إلى خادم البوت بالمفتاح المشترك.
export async function bridge<T = any>(path: string, body?: object, method = body ? 'POST' : 'GET'): Promise<T> {
  const c = await bridgeConf();
  if (!c) throw new Error('خادم البوت غير مضبوط في الإعدادات');
  const r = await fetch(`${c.url}${path}`, {
    method, headers: { 'x-bridge-key': c.secret, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000),
  }).catch(e => { throw new Error(`تعذّر الوصول لخادم البوت: ${(e as Error).message}`); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `خادم البوت رد بخطأ (${r.status})`);
  return j as T;
}

// رابط موقّع لملف محفوظ على خادم البوت، صالح 6 ساعات (فيسبوك وإنستغرام يسحبان منه).
export async function bridgeMediaUrl(m: SchedMedia): Promise<string> {
  const c = await bridgeConf();
  if (!c || !m.bridgeId) throw new Error('الفيديو محفوظ على خادم البوت، وعنوانه غير مضبوط في الإعدادات');
  const exp = Date.now() + 6 * 3600_000;
  return `${c.url}/media/${m.bridgeId}?exp=${exp}&sig=${signBridge(c.secret, m.bridgeId, exp)}`;
}

// استدعاء أي دالة من Bot API: عبر خادم البوت إن وُجد، وإلا عبر خادم تليجرام العام.
export async function tgCall(method: string, params: Record<string, unknown>): Promise<{ ok: boolean; result?: any; description?: string }> {
  if (await bridgeConf()) return bridge('/call', { method, params });
  const token = await getSetting('TELEGRAM_BOT_TOKEN');
  if (!token) return { ok: false, description: 'Unauthorized: لا يوجد مفتاح بوت' };
  return fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params),
  }).then(r => r.json());
}

// رسالة نصية إلى مجموعة البوت (إن كانت مضبوطة). لا ترمي خطأ: الإشعار إضافة لا تعطّل النشر.
export async function notifyGroup(text: string): Promise<void> {
  const chat = await getSetting('TELEGRAM_GROUP_ID');
  if (!chat || !text) return;
  for (let i = 0; i < text.length; i += 4000)
    await tgCall('sendMessage', { chat_id: chat, text: text.slice(i, i + 4000), link_preview_options: { is_disabled: true } }).catch(() => {});
}
