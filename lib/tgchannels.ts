// قنوات تليجرام التي ينشر فيها البوت: أي قناة يُضاف فيها البوت مشرفاً تُسجَّل تلقائياً،
// ويختار الأدمن منها عند الجدولة. القائمة محفوظة مشفّرة مع الإعدادات (TG_CHANNELS).
// الاكتشاف: getUpdates (تحديثات my_chat_member) عند فتح قسم الجدولة، أو من خادم البوت إن كان يعمل.
// وتليجرام لا يحفظ التحديثات أكثر من 24 ساعة، فالقناة الأقدم تُضاف يدوياً بمعرّفها.
import { getSetting, saveInternal, canStore } from './settings';
import { bridgeConf, tgCall } from './bridge';
import type { TgChannel } from './types';

export async function listChannels(): Promise<TgChannel[]> {
  try { return JSON.parse((await getSetting('TG_CHANNELS')) || '[]'); } catch { return []; }
}
async function save(list: TgChannel[]) {
  if (canStore()) await saveInternal({ TG_CHANNELS: JSON.stringify(list) });
}
const canPost = (m: any) => m && (m.status === 'creator' || (m.status === 'administrator' && m.can_post_messages !== false));
const fromChat = (c: any): TgChannel => ({ id: String(c.id), title: c.title || c.username || String(c.id), username: c.username || undefined });

// تحديث القائمة من حدث تغيّر صلاحية البوت في قناة (من getUpdates أو من خادم البوت).
export function applyMember(list: TgChannel[], chat: any, member: any): boolean {
  if (chat?.type !== 'channel') return false;
  const id = String(chat.id), i = list.findIndex(x => x.id === id);
  if (canPost(member)) {
    const c = fromChat(chat);
    if (i < 0) { list.push(c); return true; }
    if (list[i].title !== c.title || list[i].username !== c.username) { list[i] = c; return true; }
    return false;
  }
  if (i >= 0) { list.splice(i, 1); return true; }
  return false;
}

export async function channelEvent(chat: any, member: any): Promise<void> {
  const list = await listChannels();
  if (applyMember(list, chat, member)) await save(list);
}

// بدون خادم البوت: نقرأ التحديثات المعلّقة من تليجرام ونسجّل القنوات الجديدة.
export async function syncChannels(): Promise<TgChannel[]> {
  const list = await listChannels();
  if (await bridgeConf()) return list; // خادم البوت يستقبل التحديثات ويرسلها للوحة
  if (!(await getSetting('TELEGRAM_BOT_TOKEN'))) return list;
  try {
    const r = await tgCall('getUpdates', { timeout: 0, limit: 100, allowed_updates: ['my_chat_member'] });
    if (!r.ok || !Array.isArray(r.result) || !r.result.length) return list;
    let changed = false;
    for (const u of r.result) if (u.my_chat_member) changed = applyMember(list, u.my_chat_member.chat, u.my_chat_member.new_chat_member) || changed;
    // تأكيد استلام التحديثات حتى لا تُقرأ مرة أخرى.
    await tgCall('getUpdates', { offset: r.result[r.result.length - 1].update_id + 1, limit: 1, timeout: 0 });
    if (changed) await save(list);
  } catch {}
  return list;
}

// إضافة قناة يدوياً بمعرّفها (@name أو رابط t.me أو رقم -100…)، بعد التأكد أن البوت مشرف ينشر فيها.
export function normChat(v: string): string {
  const s = v.trim().replace(/^https?:\/\/(www\.)?(t|telegram)\.me\//i, '').replace(/\/.*$/, '');
  return /^-?\d+$/.test(s) ? s : '@' + s.replace(/^@/, '');
}
export async function addChannel(handle: string): Promise<TgChannel> {
  const chat = normChat(handle);
  const c = await tgCall('getChat', { chat_id: chat });
  if (!c.ok) throw new Error(/not found/i.test(c.description || '') ? 'القناة غير موجودة. للقناة الخاصة اكتب رقمها (-100…)' : c.description || 'تعذّر الوصول للقناة');
  if (c.result.type !== 'channel') throw new Error('هذا ليس قناة');
  const me = await tgCall('getMe', {});
  const m = await tgCall('getChatMember', { chat_id: c.result.id, user_id: me.result?.id });
  if (!canPost(m.result)) throw new Error('البوت ليس مشرفاً بصلاحية النشر في هذه القناة');
  const list = await listChannels();
  applyMember(list, c.result, m.result);
  await save(list);
  return fromChat(c.result);
}

export async function removeChannel(id: string): Promise<void> {
  const list = (await listChannels()).filter(x => x.id !== id);
  await save(list);
}

// القنوات الافتراضية لمنشور لم تُحدد قنواته: كل القنوات المسجلة، وإلا القناة القديمة من الإعدادات.
export async function defaultChats(): Promise<string[]> {
  const list = await listChannels();
  if (list.length) return list.map(c => c.id);
  return [normChat((await getSetting('TELEGRAM_CHAT_ID')) || '@awqaflibya')];
}
