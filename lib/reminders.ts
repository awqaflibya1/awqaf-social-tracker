// التذكير بإرجاع المعدات عبر بوت تليجرام:
// مساء اليوم السابق، وصباح يوم الإرجاع، ونهاية دوامه إن لم ترجع، ثم كل يوم بعده. ومعه التذكير بقائمة ما قبل الخروج إن لم تكتمل.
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

// قائمة ما قبل الخروج غير مكتملة: مساء اليوم السابق، وصباح يوم الخروج.
async function runChecks(day: string, tomorrow: string, hour: number): Promise<number> {
  const rows = await q<{ id: number; title: string; place: string; starts_on: string; holder: string; telegram_id: string | null; left: string[] }>(`select t.id,t.title,t.place,t.starts_on,u.name holder,u.telegram_id,
      array_agg(ci.label order by ci.live,ci.id) "left"
    from tasks t join task_members m on m.task_id=t.id and 'gear'=any(m.roles) join users u on u.id=m.user_id
    join check_items ci on ci.active and (not ci.live or exists(select 1 from task_members x where x.task_id=t.id and 'live'=any(x.roles)))
    where t.status='open' and t.starts_on in ($1,$2) and not exists(select 1 from task_checks c where c.task_id=t.id and c.item_id=ci.id)
    group by t.id,u.id`, [day, tomorrow]);
  let sent = 0;
  for (const r of rows) {
    const kind = dueKind(r.starts_on, day, tomorrow, hour);
    if (kind !== 'eve' && kind !== 'morning') continue;
    if (!(await q('insert into task_reminders(task_id,kind,on_day) values ($1,$2,$3) on conflict do nothing returning task_id', [r.id, kind, day])).length) continue;
    const text = `📋 ${kind === 'eve' ? 'الخروج غداً' : 'الخروج اليوم'} وقائمة ما قبل الخروج لم تكتمل\nالمهمة: ${r.title}${r.place ? ` (${r.place})` : ''}\nمسؤول المعدات: ${r.holder}\n${r.left.map(x => `▫️ ${x}`).join('\n')}`;
    if (await deliver(r.telegram_id, text, false)) sent++;
    else await q('delete from task_reminders where task_id=$1 and kind=$2 and on_day=$3', [r.id, kind, day]);
  }
  return sent;
}

// للموظف في الخاص، وإلا في المجموعة. alsoGroup: تصل المجموعة في كل الأحوال.
async function deliver(telegramId: string | null, text: string, alsoGroup: boolean): Promise<boolean> {
  const group = await getSetting('TELEGRAM_GROUP_ID');
  const send = (chat: string | number) => tgCall('sendMessage', { chat_id: chat, text }).then(x => !!x.ok, () => false);
  const direct = telegramId ? await send(Number(telegramId)) : false;
  const inGroup = group && (!direct || alsoGroup) ? await send(group) : false;
  return direct || inGroup;
}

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
    if (await deliver(r.telegram_id, text, kind.startsWith('late'))) sent++;
    // لم تصل لأحد (البوت متوقف مثلاً): نلغي الحجز فتحاول الدورة القادمة.
    else await q('delete from reminders where kind=$1 and on_day=$2 and loan_id=any($3)', [kind, day, g.map(x => x.id)]);
  }
  return { sent: sent + await runChecks(day, tomorrow, hour) };
}
