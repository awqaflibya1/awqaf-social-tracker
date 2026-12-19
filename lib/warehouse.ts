// المخزن: المعدات والعهدة والإرجاع وسجل الأضرار.
// الإرجاع لا يثبت إلا من أمين المخزن، ومعه حالة إجبارية لكل قطعة. غير السليمة يُكتب ضررها،
// ويُسجل معه التاريخ والمهمة ومن كانت في عهدته تلقائياً، ويبقى في تاريخ المعدة دائماً.
import { AppError, q, today, tx, type Db } from './db';
import { stockAction, voucher } from './stock';
import { can, log, need, type User } from './users';

const KIND = { repair: 'يحتاج صيانة', broken: 'تالف', missing: 'جزء مفقود' } as const;
export const ids = (x: unknown) => [...new Set((Array.isArray(x) ? x : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];

// كل المعدات مع مكانها الحالي: في المخزن، أو عند من وفي أي مهمة ومتى ترجع.
export async function listItems() {
  return q(`select i.id,i.code,i.name,i.category,i.serial,i.notes,i.state,
      l.id loan_id,l.holder_id,h.name holder,l.due_on,l.out_at,l.received_at,t.id task_id,t.title task,t.place,(l.due_on<$1) late,
      (select json_build_object('task',t2.title,'from',t2.starts_on,'to',t2.gear_due) from bookings b join tasks t2 on t2.id=b.task_id where b.item_id=i.id and t2.status='open' order by t2.starts_on limit 1) next_booking,
      (select count(*)::int from damages d where d.item_id=i.id) damages
    from items i left join loans l on l.item_id=i.id and l.in_at is null left join users h on h.id=l.holder_id left join tasks t on t.id=l.task_id
    where i.state<>'retired' order by i.category,i.code`, [today()]);
}

export async function itemHistory(id: number) {
  const [loans, damages] = await Promise.all([
    q(`select l.id,l.out_at,l.out_note,l.received_at,l.due_on,l.in_at,l.in_condition,l.in_note,h.name holder,t.title task,o.name out_by,r.name in_by
      from loans l join users h on h.id=l.holder_id join tasks t on t.id=l.task_id join users o on o.id=l.out_by left join users r on r.id=l.in_by where l.item_id=$1 order by l.id desc limit 200`, [id]),
    q(`select d.id,d.kind,d.description,d.recorded_at,d.holder_comment,d.holder_id,d.resolved_at,d.resolved_note,h.name holder,t.title task,r.name recorded_by,s.name resolved_by
      from damages d join users h on h.id=d.holder_id join tasks t on t.id=d.task_id join users r on r.id=d.recorded_by left join users s on s.id=d.resolved_by where d.item_id=$1 order by d.id desc`, [id]),
  ]);
  return { loans, damages };
}

// عهدتي الحالية، والأضرار المسجلة عليّ.
export async function myGear(u: User) {
  return q(`select l.id loan_id,i.code,i.name,t.title task,l.due_on,l.received_at,(l.due_on<$2) late from loans l join items i on i.id=l.item_id join tasks t on t.id=l.task_id
    where l.holder_id=$1 and l.in_at is null order by l.due_on,i.code`, [u.id, today()]);
}

export async function myDamages(u: User) {
  return q(`select d.id,i.code,i.name,t.title task,d.kind,d.description,d.recorded_at,d.holder_comment,d.resolved_at from damages d join items i on i.id=d.item_id join tasks t on t.id=d.task_id
    where d.holder_id=$1 order by d.id desc limit 50`, [u.id]);
}

export async function openTask(c: Db, id: number) {
  const t = (await c.query('select * from tasks where id=$1 for update', [id])).rows[0];
  if (!t) throw new AppError('المهمة غير موجودة', 404);
  if (t.status !== 'open') throw new AppError('المهمة مغلقة', 409);
  return t;
}
async function lockItems(c: Db, list: number[]) {
  if (!list.length) throw new AppError('اختر معدة واحدة على الأقل');
  const r = await c.query('select * from items where id=any($1) order by id for update', [list]);
  if (r.rows.length !== list.length) throw new AppError('إحدى المعدات غير موجودة', 404);
  return r.rows as { id: number; code: string; name: string; state: string }[];
}
// المعدة محجوزة لمهمة أخرى تتقاطع مع هذه الفترة.
async function conflict(c: Db, item: number, task: number, from: string, to: string) {
  return (await c.query(`select t.title,t.starts_on,t.gear_due from bookings b join tasks t on t.id=b.task_id where b.item_id=$1 and t.id<>$2 and t.status='open' and t.starts_on<=$4 and t.gear_due>=$3 limit 1`, [item, task, from, to])).rows[0];
}
const usable = (i: { code: string; state: string }) => { if (i.state !== 'ok') throw new AppError(`${i.code}: ${i.state === 'repair' ? 'في الصيانة' : i.state === 'lost' ? 'مفقودة' : 'خارج الخدمة'}، لا تخرج في مهمة`, 409); };

export async function storeAction(u: User, b: any): Promise<object> {
  const id = Number(b.id) || 0;
  switch (b.action) {
    case 'item': {
      need(u, 'store');
      const code = String(b.code || '').trim().slice(0, 40), name = String(b.name || '').trim().slice(0, 120);
      if (!code || !name) throw new AppError('اكتب رقم المعدة واسمها');
      const v = [code, name, String(b.category || '').trim().slice(0, 60) || 'أخرى', String(b.serial || '').trim().slice(0, 80), String(b.notes || '').trim().slice(0, 1000)];
      return tx(async c => {
        if ((await c.query('select 1 from items where code=$1 and id<>$2', [code, id])).rows.length) throw new AppError('رقم المعدة مستعمل من قبل', 409);
        const r = id ? await c.query('update items set code=$1,name=$2,category=$3,serial=$4,notes=$5 where id=$6 returning id', [...v, id])
          : await c.query('insert into items(code,name,category,serial,notes) values ($1,$2,$3,$4,$5) returning id', v);
        if (!r.rows.length) throw new AppError('المعدة غير موجودة', 404);
        await log(c, u, id ? 'update' : 'create', 'item', r.rows[0].id, `${code} ${name}`);
        return { id: r.rows[0].id };
      });
    }
    case 'retire': return tx(async c => {
      need(u, 'store');
      const [it] = await lockItems(c, [id]);
      if ((await c.query('select 1 from loans where item_id=$1 and in_at is null', [id])).rows.length) throw new AppError('المعدة خارج المخزن. أرجعها أولاً', 409);
      await c.query(`update items set state='retired' where id=$1`, [id]);
      await c.query('delete from bookings where item_id=$1', [id]);
      await log(c, u, 'retire', 'item', id, it.code);
      return {};
    });
    case 'book': return tx(async c => {
      const t = await openTask(c, Number(b.task_id));
      const gear = await c.query(`select 1 from task_members where task_id=$1 and user_id=$2 and 'gear'=any(roles)`, [t.id, u.id]);
      if (!gear.rows.length) need(u, 'store', 'tasks');
      for (const it of await lockItems(c, ids(b.items))) {
        usable(it);
        const x = await conflict(c, it.id, t.id, t.starts_on, t.gear_due);
        if (x) throw new AppError(`${it.code} محجوزة لمهمة «${x.title}» من ${x.starts_on} إلى ${x.gear_due}`, 409);
        const l = (await c.query('select due_on from loans where item_id=$1 and task_id<>$2 and in_at is null', [it.id, t.id])).rows[0];
        if (l && l.due_on >= t.starts_on) throw new AppError(`${it.code} في عهدة موظف وترجع ${l.due_on}`, 409);
        await c.query('insert into bookings(item_id,task_id) values ($1,$2) on conflict do nothing', [it.id, t.id]);
        await log(c, u, 'book', 'item', it.id, t.title);
      }
      return {};
    });
    case 'unbook': return tx(async c => {
      const gear = await c.query(`select 1 from task_members where task_id=$1 and user_id=$2 and 'gear'=any(roles)`, [Number(b.task_id), u.id]);
      if (!gear.rows.length) need(u, 'store', 'tasks');
      await c.query('delete from bookings where item_id=$1 and task_id=$2', [id, Number(b.task_id)]);
      await log(c, u, 'unbook', 'item', id);
      return {};
    });
    // تسليم المعدات: تخرج باسم مسؤول المعدات في المهمة.
    case 'checkout': return tx(async c => {
      need(u, 'store');
      const t = await openTask(c, Number(b.task_id));
      const holder = (await c.query(`select m.user_id,x.name from task_members m join users x on x.id=m.user_id where m.task_id=$1 and 'gear'=any(m.roles)`, [t.id])).rows[0];
      if (!holder) throw new AppError('لا يوجد مسؤول معدات في المهمة', 409);
      if (t.gear_due < today()) throw new AppError('موعد إرجاع المعدات في هذه المهمة فات. عدّل المهمة أولاً', 409);
      for (const it of await lockItems(c, ids(b.items))) {
        usable(it);
        const o = (await c.query('select h.name,t.title from loans l join users h on h.id=l.holder_id join tasks t on t.id=l.task_id where l.item_id=$1 and l.in_at is null', [it.id])).rows[0];
        if (o) throw new AppError(`${it.code} غير موجودة في المخزن: عند ${o.name} في مهمة «${o.title}»`, 409);
        const x = await conflict(c, it.id, t.id, today(), t.gear_due);
        if (x) throw new AppError(`${it.code} محجوزة لمهمة «${x.title}» من ${x.starts_on} إلى ${x.gear_due}`, 409);
        await c.query('insert into loans(item_id,task_id,holder_id,due_on,out_by,out_note) values ($1,$2,$3,$4,$5,$6)', [it.id, t.id, holder.user_id, t.gear_due, u.id, String(b.notes?.[it.id] || '').trim().slice(0, 500)]);
        await c.query('delete from bookings where item_id=$1 and task_id=$2', [it.id, t.id]);
        await log(c, u, 'checkout', 'item', it.id, `${holder.name}: ${t.title}`);
      }
      const gone = await c.query(`select i.code,i.name,i.serial,l.out_note note from loans l join items i on i.id=l.item_id where l.task_id=$1 and l.in_at is null and l.item_id=any($2) order by i.code`, [t.id, ids(b.items)]);
      return { holder: holder.name, voucher: await voucher(c, u, 'out', { task: t, person: holder.name, lines: gone.rows }) };
    });
    // الموظف يؤكد أنه استلم ما في عهدته.
    case 'received': {
      const r = await q('update loans set received_at=now() where holder_id=$1 and in_at is null and received_at is null and id=any($2) returning id', [u.id, ids(b.loans)]);
      return { count: r.length };
    }
    case 'return': return tx(async c => {
      need(u, 'store');
      const l = (await c.query('select l.*,i.code from loans l join items i on i.id=l.item_id where l.id=$1 for update of l,i', [Number(b.loan_id)])).rows[0];
      if (!l) throw new AppError('العهدة غير موجودة', 404);
      if (l.in_at) throw new AppError('سُجل إرجاع هذه المعدة من قبل', 409);
      const cond = String(b.condition || ''), note = String(b.note || '').trim().slice(0, 1000);
      if (!['ok', 'damaged', 'lost'].includes(cond)) throw new AppError('حدد حالة المعدة: سليمة أو غير سليمة');
      if (cond !== 'ok' && note.length < 3) throw new AppError('اكتب الضرر: ما الذي حصل للمعدة؟');
      const kind = cond === 'lost' ? 'missing' : String(b.kind || '');
      if (cond === 'damaged' && !Object.hasOwn(KIND, kind)) throw new AppError('حدد نوع الضرر');
      await c.query('update loans set in_at=now(),in_by=$2,in_condition=$3,in_note=$4 where id=$1', [l.id, u.id, cond, note || null]);
      if (cond !== 'ok') {
        await c.query('insert into damages(item_id,loan_id,task_id,holder_id,kind,description,recorded_by) values ($1,$2,$3,$4,$5,$6,$7)', [l.item_id, l.id, l.task_id, l.holder_id, kind, note, u.id]);
        await c.query('update items set state=$2 where id=$1', [l.item_id, cond === 'lost' ? 'lost' : 'repair']);
      }
      await log(c, u, 'return', 'item', l.item_id, cond === 'ok' ? 'سليمة' : note);
      return {};
    });
    // انتهت الصيانة (أو وُجدت المفقودة): ترجع متاحة، والضرر يبقى في السجل.
    case 'repaired': return tx(async c => {
      need(u, 'store');
      const [it] = await lockItems(c, [id]);
      if (it.state !== 'repair' && it.state !== 'lost') throw new AppError('المعدة ليست في الصيانة', 409);
      const note = String(b.note || '').trim().slice(0, 1000);
      if (note.length < 3) throw new AppError('اكتب ما تم إصلاحه');
      await c.query('update damages set resolved_at=now(),resolved_by=$2,resolved_note=$3 where item_id=$1 and resolved_at is null', [id, u.id, note]);
      await c.query(`update items set state='ok' where id=$1`, [id]);
      await log(c, u, 'repaired', 'item', id, note);
      return {};
    });
    case 'comment': {
      const text = String(b.text || '').trim().slice(0, 1000);
      if (!text) throw new AppError('اكتب التوضيح');
      const r = await q('update damages set holder_comment=$3 where id=$1 and holder_id=$2 and holder_comment is null returning id', [id, u.id, text]);
      if (!r.length) throw new AppError('التوضيح لصاحب العهدة، ومرة واحدة', 403);
      return {};
    }
  }
  return stockAction(u, b);
}

export const seesStore = (u: User) => can(u, 'store', 'tasks');
