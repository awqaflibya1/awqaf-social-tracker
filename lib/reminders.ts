// التذكير بإرجاع المعدات عبر بوت تليجرام:
// مساء اليوم السابق، وصباح يوم الإرجاع، ونهاية دوامه إن لم ترجع، ثم كل يوم بعده.
// الرسالة للموظف في الخاص (إن كان رقمه في تليجرام محفوظاً)، وإلا في مجموعة البوت. التأخير يصل المجموعة دائماً.
import { hasDb, q, today } from './db';
import { tgCall } from './bridge';
import { getSetting } from './settings';

type Row = { id: number; code: string; name: string; due_on: string; task: string; holder: string; telegram_id: string | null; holder_id: number };

// أي تذكير يستحق الآن؟ (بتوقيت ليبيا). دالة مستقلة حتى تُختبر وحدها.
export function dueKind(due: string, day: string, tomorrow: string, hour: number): 'eve' | 'morning' | 'late0' | 'late' | null {
  if (due === tomorrow) return hour >= 18 ? 'eve' : null;
  if (due === day) return hour >= 16 ? 'late0' : hour >= 8 ? 'morning' : null;
  if (due < day) return hour >= 9 ? 'late' : null;
  return null;
}
const daysLate = (due: string, day: string) => Math.round((Date.parse(day) - Date.parse(due)) / 864e5);

export async function runReminders(now = new Date()): Promise<{ sent: number }> {
  if (!hasDb()) return { sent: 0 };
  const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Africa/Tripoli', hour: '2-digit', hour12: false }));
  const at = (d: number) => new Date(now.getTime() + d * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
  const day = at(0), tomorrow = at(1);
  const rows = await q<Row>(`select l.id,i.code,i.name,l.due_on,t.title task,h.name holder,h.telegram_id,l.holder_id from loans l join items i on i.id=l.item_id
    join tasks t on t.id=l.task_id join users h on h.id=l.holder_id where l.in_at is null and l.due_on<=$1 order by i.code`, [tomorrow]);
  const groups = new Map<string, { kind: string; rows: Row[] }>();
  for (const r of rows) {
    const kind = dueKind(r.due_on, day, tomorrow, hour);
    if (!kind) continue;
    // الحجز قبل الإرسال: دورتان معاً لا ترسلان التذكير مرتين.
    const mine = await q('insert into reminders(loan_id,kind,on_day) values ($1,$2,$3) on conflict do nothing returning loan_id', [r.id, kind, day]);
    if (!mine.length) continue;
    const k = `${r.holder_id}|${kind}|${r.task}|${r.due_on}`;
    (groups.get(k) || groups.set(k, { kind, rows: [] }).get(k)!).rows.push(r);
  }
  let sent = 0;
  for (const { kind, rows: g } of groups.values()) {
    const r = g[0], n = daysLate(r.due_on, day);
    const head = kind === 'eve' ? 'غداً موعد إرجاع المعدات' : kind === 'morning' ? 'اليوم موعد إرجاع المعدات'
      : kind === 'late0' ? 'انتهى موعد إرجاع المعدات اليوم ولم تُسجل راجعة' : `تأخر إرجاع المعدات (عدد الأيام: ${n})`;
    const text = `${kind.startsWith('late') ? '🔴' : '🔔'} ${head}\nالموظف: ${r.holder}\nالمهمة: ${r.task}\n${g.map(x => `• ${x.code} ${x.name}`).join('\n')}\nيتوقف التذكير عندما يؤكد أمين المخزن الإرجاع.`;
    const group = await getSetting('TELEGRAM_GROUP_ID');
    const send = (chat: string | number) => tgCall('sendMessage', { chat_id: chat, text }).then(x => !!x.ok, () => false);
    const direct = r.telegram_id ? await send(Number(r.telegram_id)) : false;
    const inGroup = group && (!direct || kind.startsWith('late')) ? await send(group) : false;
    if (direct || inGroup) sent++;
    // لم تصل لأحد (البوت متوقف مثلاً): نلغي الحجز فتحاول الدورة القادمة.
    else await q('delete from reminders where kind=$1 and on_day=$2 and loan_id=any($3)', [kind, day, g.map(x => x.id)]);
  }
  return { sent };
}
