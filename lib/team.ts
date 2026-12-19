// جاهزية الفريق: من متوفر ومن مشغول في فترة معينة، وأيام عدم التوفر. للمنسق والمدير.
import { AppError, q, today, tx } from './db';
import { isDate } from './tasks';
import { log, need, type User } from './users';

export async function team(u: User, from: string | null, to: string | null) {
  need(u, 'tasks');
  const a = from || today(), b = to || a;
  if (!isDate(a) || !isDate(b) || b < a) throw new AppError('حدد فترة صحيحة');
  // مهمة واحدة أو غياب واحد داخل الفترة يكفي ليُعدّ الموظف مشغولاً.
  const people = await q(`select u.id,u.name,
      (select coalesce(json_agg(json_build_object('id',t.id,'title',t.title,'from',t.starts_on,'to',t.ends_on) order by t.starts_on),'[]') from task_members m join tasks t on t.id=m.task_id
        where m.user_id=u.id and t.status='open' and t.starts_on<=$2 and t.ends_on>=$1) tasks,
      (select coalesce(json_agg(json_build_object('id',w.id,'from',w.from_on,'to',w.to_on) order by w.from_on),'[]') from away w where w.user_id=u.id and w.from_on<=$2 and w.to_on>=$1) away,
      (select count(*)::int from loans l where l.holder_id=u.id and l.in_at is null and l.due_on<$3) late
    from users u where u.active order by u.name`, [a, b, today()]);
  return { from: a, to: b, people };
}

export async function teamAction(u: User, b: any): Promise<object> {
  need(u, 'tasks');
  if (b.action === 'away') {
    if (!isDate(b.from) || !isDate(b.to) || b.to < b.from) throw new AppError('حدد فترة صحيحة');
    return tx(async c => {
      const x = (await c.query('select id,name from users where id=$1 and active for update', [Number(b.user_id) || 0])).rows[0];
      if (!x) throw new AppError('الموظف غير موجود', 404);
      if ((await c.query('select 1 from away where user_id=$1 and from_on<=$3 and to_on>=$2', [x.id, b.from, b.to])).rows.length) throw new AppError('مسجل غير متوفر في جزء من هذه الفترة', 409);
      await c.query('insert into away(user_id,from_on,to_on,created_by) values ($1,$2,$3,$4)', [x.id, b.from, b.to, u.id]);
      await log(c, u, 'away', 'user', x.id, `${x.name}: ${b.from} إلى ${b.to}`);
      const t = await c.query(`select t.title from task_members m join tasks t on t.id=m.task_id where m.user_id=$1 and t.status='open' and t.starts_on<=$3 and t.ends_on>=$2`, [x.id, b.from, b.to]);
      return { warnings: t.rows.map((r: any) => `${x.name} في مهمة «${r.title}» في هذه الفترة`) };
    });
  }
  if (b.action === 'back') return tx(async c => {
    const r = await c.query('delete from away where id=$1 returning user_id', [Number(b.id) || 0]);
    if (!r.rows.length) throw new AppError('السجل غير موجود', 404);
    await log(c, u, 'back', 'user', r.rows[0].user_id);
    return {};
  });
  throw new AppError('طلب غير معروف');
}
