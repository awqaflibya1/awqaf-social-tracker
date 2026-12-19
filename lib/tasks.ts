// المهام والفرق. المهمة لا تُغلق قبل رجوع كل معداتها وتأكيد اكتمال الأرشيف.
import { AppError, one, q, today, tx, type Db } from './db';
import { can, log, need, type User } from './users';

export const ROLES = { lead: 'قائد المهمة', gear: 'مسؤول المعدات', archive: 'مسؤول الأرشفة', photo: 'مصور', video: 'مصور فيديو', edit: 'مونتاج', design: 'مصمم', live: 'بث مباشر' } as const;
export const isDate = (s: unknown): s is string => /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !Number.isNaN(Date.parse(String(s))) && new Date(String(s)).toISOString().startsWith(String(s));

type Member = { user_id: number; roles: string[] };
function parse(b: any) {
  const title = String(b.title || '').trim().slice(0, 200);
  if (!title) throw new AppError('اكتب اسم المهمة');
  if (!isDate(b.starts_on) || !isDate(b.ends_on) || !isDate(b.gear_due)) throw new AppError('حدد تاريخ الخروج والعودة وإرجاع المعدات');
  if (b.ends_on < b.starts_on) throw new AppError('تاريخ العودة قبل تاريخ الخروج');
  if (b.gear_due < b.ends_on) throw new AppError('موعد إرجاع المعدات قبل نهاية المهمة');
  const kind = b.kind === 'team' ? 'team' : 'single';
  const seen = new Set<number>();
  let members: Member[] = (Array.isArray(b.members) ? b.members : []).map((m: any) => ({
    user_id: Number(m.user_id), roles: [...new Set<string>((Array.isArray(m.roles) ? m.roles : []).map(String))].filter(r => Object.hasOwn(ROLES, r)),
  })).filter((m: Member) => m.user_id && !seen.has(m.user_id) && seen.add(m.user_id));
  if (!members.length) throw new AppError('اختر موظفاً واحداً على الأقل');
  if (kind === 'single') {
    if (members.length > 1) throw new AppError('المهمة الفردية لشخص واحد. اختر «فريق» لأكثر من شخص');
    members = [{ user_id: members[0].user_id, roles: ['lead', 'gear', 'archive', ...members[0].roles.filter(r => r === 'live')] }];
  } else for (const r of ['gear', 'archive'] as const)
    if (members.filter(m => m.roles.includes(r)).length !== 1) throw new AppError(`حدد شخصاً واحداً بدور «${ROLES[r]}»`);
  return { title, kind, place: String(b.place || '').trim().slice(0, 200), notes: String(b.notes || '').trim().slice(0, 2000), starts_on: b.starts_on as string, ends_on: b.ends_on as string, gear_due: b.gear_due as string, members };
}

async function setMembers(c: Db, id: number, members: Member[]) {
  const r = await c.query('select id from users where active and id=any($1)', [members.map(m => m.user_id)]);
  if (r.rows.length !== members.length) throw new AppError('أحد الموظفين غير موجود أو حسابه موقوف');
  await c.query('delete from task_members where task_id=$1', [id]);
  for (const m of members) await c.query('insert into task_members(task_id,user_id,roles) values ($1,$2,$3)', [id, m.user_id, m.roles]);
}

// من في مهمة أخرى أو غير متوفر في نفس الأيام (للتنبيه، لا للمنع).
async function clashes(c: Db, id: number, t: ReturnType<typeof parse>): Promise<string[]> {
  const r = await c.query(`select u.name, t.title from task_members m join tasks t on t.id=m.task_id join users u on u.id=m.user_id
    where t.status='open' and t.id<>$1 and m.user_id=any($2) and t.starts_on<=$4 and t.ends_on>=$3 order by u.name`, [id, t.members.map(m => m.user_id), t.starts_on, t.ends_on]);
  const a = await c.query('select distinct u.name from away w join users u on u.id=w.user_id where w.user_id=any($1) and w.from_on<=$3 and w.to_on>=$2 order by u.name', [t.members.map(m => m.user_id), t.starts_on, t.ends_on]);
  return [...r.rows.map((x: any) => `${x.name} في مهمة «${x.title}» في نفس الأيام`), ...a.rows.map((x: any) => `${x.name} غير متوفر في هذه الأيام`)];
}

export async function listTasks(u: User) {
  const all = can(u, 'tasks', 'store');
  return q(`select t.id,t.title,t.kind,t.place,t.starts_on,t.ends_on,t.gear_due,t.notes,t.status,t.archive_ok_at,a.name archive_ok_by,
      (select coalesce(json_agg(json_build_object('user_id',m.user_id,'name',x.name,'roles',m.roles) order by x.name),'[]') from task_members m join users x on x.id=m.user_id where m.task_id=t.id) members,
      (select coalesce(json_agg(json_build_object('loan_id',l.id,'code',i.code,'name',i.name,'holder',h.name,'out_at',l.out_at,'in_at',l.in_at,'in_condition',l.in_condition) order by i.code),'[]')
        from loans l join items i on i.id=l.item_id join users h on h.id=l.holder_id where l.task_id=t.id) gear,
      (select coalesce(json_agg(json_build_object('id',i.id,'code',i.code,'name',i.name) order by i.code),'[]') from bookings b join items i on i.id=b.item_id where b.task_id=t.id) booked,
      (select coalesce(json_agg(json_build_object('id',ci.id,'label',ci.label,'live',ci.live,'by',cu.name,'at',tc.done_at) order by ci.live,ci.id),'[]')
        from check_items ci left join task_checks tc on tc.item_id=ci.id and tc.task_id=t.id left join users cu on cu.id=tc.done_by
        where (ci.active or tc.task_id is not null) and (not ci.live or exists(select 1 from task_members lm where lm.task_id=t.id and 'live'=any(lm.roles)))) checks
    from tasks t left join users a on a.id=t.archive_ok_by
    where $1 or exists(select 1 from task_members m where m.task_id=t.id and m.user_id=$2)
    order by (t.status='open') desc, t.starts_on desc, t.id desc limit 200`, [all, u.id]);
}

export const checkItems = () => q('select id,label,live from check_items where active order by live,id');

const lock = async (c: Db, id: number) => {
  const t = (await c.query('select * from tasks where id=$1 for update', [id])).rows[0];
  if (!t) throw new AppError('المهمة غير موجودة', 404);
  return t;
};
const openTask = async (c: Db, id: number) => {
  const t = await lock(c, id);
  if (t.status !== 'open') throw new AppError('المهمة مغلقة', 409);
  return t;
};

export async function taskAction(u: User, b: any): Promise<object> {
  const id = Number(b.id) || 0;
  switch (b.action) {
    case 'create': case 'update': {
      need(u, 'tasks');
      const t = parse(b);
      return tx(async c => {
        let tid = id;
        const vals = [t.title, t.kind, t.place, t.starts_on, t.ends_on, t.gear_due, t.notes];
        if (b.action === 'create') {
          tid = (await c.query('insert into tasks(title,kind,place,starts_on,ends_on,gear_due,notes,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id', [...vals, u.id])).rows[0].id;
        } else {
          await openTask(c, tid);
          const out = await c.query('select distinct holder_id from loans where task_id=$1 and in_at is null', [tid]);
          if (out.rows.some((x: any) => !t.members.some(m => m.user_id === x.holder_id))) throw new AppError('لا يمكن إزالة موظف في عهدته معدات من هذه المهمة', 409);
          await c.query('update tasks set title=$1,kind=$2,place=$3,starts_on=$4,ends_on=$5,gear_due=$6,notes=$7 where id=$8', [...vals, tid]);
          await c.query('update loans set due_on=$2 where task_id=$1 and in_at is null', [tid, t.gear_due]);
          const bad = await c.query(`select i.code from bookings b join items i on i.id=b.item_id join bookings o on o.item_id=b.item_id and o.task_id<>b.task_id
            join tasks t on t.id=o.task_id where b.task_id=$1 and t.status='open' and t.starts_on<=$3 and t.gear_due>=$2`, [tid, t.starts_on, t.gear_due]);
          if (bad.rows.length) throw new AppError(`التواريخ الجديدة تتعارض مع حجز آخر: ${bad.rows.map((x: any) => x.code).join('، ')}`, 409);
        }
        await setMembers(c, tid, t.members);
        await log(c, u, b.action, 'task', tid, t.title);
        return { id: tid, warnings: await clashes(c, tid, t) };
      });
    }
    // بند من قائمة ما قبل الخروج: يؤشره أي عضو في المهمة، ويُسجل باسمه.
    case 'check': return tx(async c => {
      const t = await openTask(c, id), item = Number(b.item_id) || 0;
      const m = await c.query('select 1 from task_members where task_id=$1 and user_id=$2', [id, u.id]);
      if (!m.rows.length) need(u, 'tasks');
      const it = (await c.query('select label from check_items where id=$1 and active', [item])).rows[0];
      if (!it) throw new AppError('البند غير موجود', 404);
      const r = b.done ? await c.query('insert into task_checks(task_id,item_id,done_by) values ($1,$2,$3) on conflict do nothing', [id, item, u.id])
        : await c.query('delete from task_checks where task_id=$1 and item_id=$2', [id, item]);
      if (r.rowCount) await log(c, u, b.done ? 'check' : 'uncheck', 'task', id, `${t.title}: ${it.label}`);
      return {};
    });
    case 'item_add': return tx(async c => {
      need(u, 'tasks');
      const label = String(b.label || '').trim().slice(0, 150);
      if (!label) throw new AppError('اكتب البند');
      const r = await c.query('insert into check_items(label,live) values ($1,$2) on conflict do nothing returning id', [label, !!b.live]);
      if (!r.rows.length) throw new AppError('البند موجود في القائمة', 409);
      await log(c, u, 'create', 'check_item', r.rows[0].id, label);
      return {};
    });
    case 'item_off': return tx(async c => {
      need(u, 'tasks');
      const r = await c.query('update check_items set active=false where id=$1 and active returning label', [id]);
      if (!r.rows.length) throw new AppError('البند غير موجود', 404);
      await log(c, u, 'retire', 'check_item', id, r.rows[0].label);
      return {};
    });
    case 'archive_ok': return tx(async c => {
      const t = await openTask(c, id);
      const m = await c.query(`select 1 from task_members where task_id=$1 and user_id=$2 and 'archive'=any(roles)`, [id, u.id]);
      if (!m.rows.length) need(u, 'tasks');
      await c.query('update tasks set archive_ok_by=$2,archive_ok_at=now() where id=$1', [id, u.id]);
      await log(c, u, 'archive_ok', 'task', id, t.title);
      return {};
    });
    case 'close': return tx(async c => {
      need(u, 'tasks');
      const t = await openTask(c, id);
      const n = (await c.query('select count(*)::int n from loans where task_id=$1 and in_at is null', [id])).rows[0].n;
      const miss = [n && `${n} من المعدات لم ترجع`, !t.archive_ok_at && 'لم يؤكد مسؤول الأرشفة اكتمال المواد'].filter(Boolean);
      if (miss.length) throw new AppError(`لا تُغلق المهمة: ${miss.join('، و')}`, 409);
      await c.query(`update tasks set status='closed',closed_at=now() where id=$1`, [id]);
      await c.query('delete from bookings where task_id=$1', [id]);
      await log(c, u, 'close', 'task', id, t.title);
      return {};
    });
    case 'cancel': return tx(async c => {
      need(u, 'tasks');
      const t = await openTask(c, id);
      if ((await c.query('select 1 from loans where task_id=$1 and in_at is null limit 1', [id])).rows.length) throw new AppError('أرجع المعدات قبل إلغاء المهمة', 409);
      await c.query(`update tasks set status='cancelled',closed_at=now() where id=$1`, [id]);
      await c.query('delete from bookings where task_id=$1', [id]);
      await log(c, u, 'cancel', 'task', id, t.title);
      return {};
    });
  }
  throw new AppError('طلب غير معروف');
}

// ملخص اليوم: للتقرير اليومي.
export async function daily() {
  const d = today();
  return one(`select (select count(*)::int from tasks where status='open' and starts_on<=$1 and ends_on>=$1) tasks,
    (select count(distinct m.user_id)::int from tasks t join task_members m on m.task_id=t.id where t.status='open' and t.starts_on<=$1 and t.ends_on>=$1) people,
    (select count(*)::int from loans where in_at is null) gear_out, (select count(*)::int from loans where in_at is null and due_on<$1) late`, [d]);
}
