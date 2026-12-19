// حركة المخزن: دخول المعدات والمواد، وصرف المواد بالكمية، والجرد، والأذونات المرقمة للطباعة.
import { AppError, one, q, tx, type Db } from './db';
import { can, log, need, type User } from './users';

export const PAPERS = { request: 'طلب خروج معدات', out: 'إذن خروج معدات', return: 'محضر إرجاع معدات', in: 'إذن دخول', issue: 'إذن صرف مواد' } as const;
type Kind = keyof typeof PAPERS;
const text = (x: unknown, n = 200) => String(x ?? '').trim().slice(0, n);
const qty = (x: unknown) => { const n = Number(x); if (!Number.isInteger(n) || n < 1 || n > 1_000_000) throw new AppError('الكمية رقم صحيح أكبر من صفر'); return n; };

// يصدر ورقة برقم متسلسل داخل السنة لكل نوع.
export async function voucher(c: Db, u: User, kind: Kind, d: { task?: any; person?: string; source?: string; ref?: string; note?: string; lines: object[] }): Promise<number> {
  await c.query('select pg_advisory_xact_lock(7314002)');
  const { task: t, ...rest } = d;
  const data = { ...rest, by: u.name, ...(t ? { task: t.title, place: t.place, from: t.starts_on, to: t.ends_on, due: t.gear_due } : {}) };
  const r = await c.query(`insert into vouchers(kind,year,seq,task_id,data,created_by)
    select $1,y,coalesce((select max(seq) from vouchers where kind=$1 and year=y),0)+1,$2,$3,$4 from (select extract(year from now() at time zone 'Africa/Tripoli')::int y) x returning id`, [kind, t?.id ?? null, JSON.stringify(data), u.id]);
  return r.rows[0].id;
}

// يراها أمين المخزن والمنسق، ومن أصدرها، وأعضاء مهمتها.
const VISIBLE = `($1 or v.created_by=$2 or exists(select 1 from task_members m where m.task_id=v.task_id and m.user_id=$2))`;
export const listVouchers = (u: User) => q(`select v.id,v.kind,v.year,v.seq,v.created_at,v.data->>'task' task,v.data->>'person' person,v.data->>'source' source,jsonb_array_length(v.data->'lines') n
  from vouchers v where ${VISIBLE} order by v.id desc limit 200`, [can(u, 'store', 'tasks'), u.id]);
export async function getVoucher(u: User, id: number) {
  const v = await one(`select v.* from vouchers v where ${VISIBLE} and v.id=$3`, [can(u, 'store', 'tasks'), u.id, id]);
  if (!v) throw new AppError('الورقة غير موجودة', 404);
  return v;
}

export const listSupplies = () => q('select id,name,unit,min_qty,qty,(qty<=min_qty) low from supplies where active order by name');
export async function supplyHistory(u: User, id: number) {
  need(u, 'store', 'tasks');
  return q(`select m.id,m.delta,m.left_qty,m.kind,m.note,m.at,m.voucher_id,x.name by_name,v.data->>'person' person,v.data->>'source' source,v.data->>'task' task
    from supply_moves m join users x on x.id=m.by_id left join vouchers v on v.id=m.voucher_id where m.supply_id=$1 order by m.id desc limit 200`, [id]);
}

async function move(c: Db, u: User, id: number, delta: number, kind: string, v: number | null, note = '') {
  const s = (await c.query('select * from supplies where id=$1 and active for update', [id])).rows[0];
  if (!s) throw new AppError('المادة غير موجودة', 404);
  if (s.qty + delta < 0) throw new AppError(`${s.name}: الموجود ${s.qty} ${s.unit} فقط`, 409);
  await c.query('update supplies set qty=qty+$2 where id=$1', [id, delta]);
  await c.query('insert into supply_moves(supply_id,delta,left_qty,kind,voucher_id,note,by_id) values ($1,$2,$3,$4,$5,$6,$7)', [id, delta, s.qty + delta, kind, v, note, u.id]);
}
const lines = (b: any) => { const l = Array.isArray(b.lines) ? b.lines.slice(0, 200) : []; if (!l.length) throw new AppError('أضف بنداً واحداً على الأقل'); return l as any[]; };

export async function stockAction(u: User, b: any): Promise<object> {
  switch (b.action) {
    // دخول: معدات (كل قطعة برقمها) ومواد بالكمية، في إذن واحد.
    case 'receive': return tx(async c => {
      need(u, 'store');
      const source = text(b.source), out: object[] = [], moves: [number, number][] = [];
      if (!source) throw new AppError('اكتب مصدر البضاعة (المورّد أو الجهة)');
      for (const l of lines(b)) {
        const name = text(l.name, 120);
        if (!name) throw new AppError('اكتب اسم كل بند');
        if (l.type === 'item') {
          const code = text(l.code, 40), serial = text(l.serial, 80);
          if (!code) throw new AppError(`اكتب رقم المعدة: ${name}`);
          const r = await c.query('insert into items(code,name,category,serial) values ($1,$2,$3,$4) on conflict do nothing returning id', [code, name, text(l.category, 60) || 'أخرى', serial]);
          if (!r.rows.length) throw new AppError(`رقم المعدة ${code} مستعمل من قبل`, 409);
          await log(c, u, 'create', 'item', r.rows[0].id, `${code} ${name}`);
          out.push({ code, name, serial, qty: 1 });
        } else {
          const n = qty(l.qty);
          const r = (await c.query(`insert into supplies(name,unit) values ($1,$2) on conflict(name) do update set active=true returning id,unit`, [name, text(l.unit, 30) || 'قطعة'])).rows[0];
          moves.push([r.id, n]);
          out.push({ name, qty: n, unit: r.unit });
        }
      }
      const v = await voucher(c, u, 'in', { source, ref: text(b.ref, 80), note: text(b.note, 500), lines: out });
      for (const [id, n] of moves) await move(c, u, id, n, 'in', v);
      await log(c, u, 'receive', 'voucher', v, source);
      return { voucher: v };
    });
    // صرف مواد لموظف، ومعها المهمة إن وُجدت. ما يُصرف لا يُنتظر رجوعه.
    case 'issue': return tx(async c => {
      need(u, 'store');
      const who = (await c.query('select name from users where id=$1 and active', [Number(b.user_id) || 0])).rows[0];
      if (!who) throw new AppError('اختر الموظف المستلم');
      const t = Number(b.task_id) ? (await c.query(`select * from tasks where id=$1 and status='open'`, [Number(b.task_id)])).rows[0] : null;
      if (Number(b.task_id) && !t) throw new AppError('المهمة غير موجودة أو مغلقة', 409);
      const want = new Map<number, number>();
      for (const l of lines(b)) want.set(Number(l.supply_id), (want.get(Number(l.supply_id)) || 0) + qty(l.qty));
      const list = [...want].sort((x, y) => x[0] - y[0]); // ترتيب ثابت للأقفال
      const info = await c.query('select id,name,unit from supplies where id=any($1)', [list.map(x => x[0])]);
      const out = list.map(([id, n]) => { const s = info.rows.find((x: any) => x.id === id); if (!s) throw new AppError('المادة غير موجودة', 404); return { name: s.name, unit: s.unit, qty: n }; });
      const v = await voucher(c, u, 'issue', { task: t, person: who.name, note: text(b.note, 500), lines: out });
      for (const [id, n] of list) await move(c, u, id, -n, 'out', v);
      await log(c, u, 'issue', 'voucher', v, who.name);
      return { voucher: v };
    });
    // الجرد: الكمية الفعلية بعد العد، والفرق يُسجل بسببه.
    case 'count': return tx(async c => {
      need(u, 'store');
      const id = Number(b.id) || 0, n = Number(b.qty), note = text(b.note, 300);
      if (b.qty === '' || b.qty == null || !Number.isInteger(n) || n < 0) throw new AppError('اكتب الكمية الموجودة فعلاً');
      const s = (await c.query('select qty,name from supplies where id=$1 for update', [id])).rows[0];
      if (!s) throw new AppError('المادة غير موجودة', 404);
      if (n === s.qty) return {};
      if (note.length < 3) throw new AppError('اكتب سبب الفرق');
      await move(c, u, id, n - s.qty, 'count', null, note);
      await log(c, u, 'count', 'supply', id, `${s.name}: ${s.qty} ← ${n}`);
      return {};
    });
    case 'supply': return tx(async c => {
      need(u, 'store');
      const min = Number(b.min_qty), name = text(b.name, 120);
      if (!name || !Number.isInteger(min) || min < 0) throw new AppError('اكتب الاسم وحد التنبيه');
      if ((await c.query('select 1 from supplies where name=$1 and id<>$2', [name, Number(b.id) || 0])).rows.length) throw new AppError('الاسم مستعمل لمادة أخرى', 409);
      const r = await c.query('update supplies set name=$2,unit=$3,min_qty=$4 where id=$1 returning id', [Number(b.id) || 0, name, text(b.unit, 30) || 'قطعة', min]);
      if (!r.rows.length) throw new AppError('المادة غير موجودة', 404);
      await log(c, u, 'update', 'supply', r.rows[0].id, name);
      return {};
    });
    // ورقة من مهمة: طلب خروج بالمعدات المحجوزة (قبل التسليم)، أو محضر بما رجع وحالته.
    case 'paper': return tx(async c => {
      const t = (await c.query('select * from tasks where id=$1', [Number(b.task_id) || 0])).rows[0];
      if (!t) throw new AppError('المهمة غير موجودة', 404);
      const gear = (await c.query(`select m.user_id,x.name from task_members m join users x on x.id=m.user_id where m.task_id=$1 and 'gear'=any(m.roles)`, [t.id])).rows[0];
      if (gear?.user_id !== u.id) need(u, 'store', 'tasks');
      const back = b.kind === 'return';
      const r = back ? await c.query(`select i.code,i.name,i.serial,l.in_condition condition,l.in_note note,h.name holder,(l.in_at is null) missing from loans l join items i on i.id=l.item_id join users h on h.id=l.holder_id where l.task_id=$1 order by i.code,l.id`, [t.id])
        : await c.query('select i.code,i.name,i.serial from bookings b join items i on i.id=b.item_id where b.task_id=$1 order by i.code', [t.id]);
      if (!r.rows.length) throw new AppError(back ? 'لم تخرج معدات في هذه المهمة' : 'احجز المعدات للمهمة أولاً، ثم اطبع الطلب', 409);
      const v = await voucher(c, u, back ? 'return' : 'request', { task: t, person: gear?.name, lines: r.rows });
      await log(c, u, 'paper', 'voucher', v, t.title);
      return { voucher: v };
    });
  }
  throw new AppError('طلب غير معروف');
}
