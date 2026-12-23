// حسابات الموظفين: الدخول والجلسات والصلاحيات.
// مستقلة عن مفتاح الدخول ومفتاح الأدمن القديمين (lib/auth.ts)، وهما باقيان لبقية الأقسام حتى ينتقل الجميع.
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { AppError, one, q, tx, type Db } from './db';
import { isAdmin } from './auth';

export const PERMS = { admin: 'مدير: كل شيء', tasks: 'منسق المهام', store: 'أمين المخزن' } as const;
export type Perm = keyof typeof PERMS;
export type User = { id: number; username: string; name: string; perms: Perm[]; must_change: boolean; active: boolean; telegram_id: string | null };

const COOKIE = 'awqaf_session';
const DAYS = 14, MAX_FAIL = 5, LOCK_MIN = 15;
const kdf = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

async function hashPass(p: string) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await kdf(p, salt, 64)).toString('base64')}`;
}
async function checkPass(p: string, stored: string) {
  const [s, h] = stored.split(':');
  const want = Buffer.from(h, 'base64'), got = await kdf(p, Buffer.from(s, 'base64'), 64);
  return want.length === got.length && timingSafeEqual(want, got);
}
const goodPass = (p: string) => { if (p.length < 8 || p.length > 200) throw new AppError('كلمة السر لا تقل عن 8 أحرف'); };

export const can = (u: User, ...p: Perm[]) => u.perms.includes('admin') || p.some(x => u.perms.includes(x));
export function need(u: User, ...p: Perm[]) { if (!can(u, ...p)) throw new AppError('ليست لديك صلاحية لهذه العملية', 403); }

export async function log(c: Db, u: User, action: string, entity: string, id: number | null, detail = '') {
  await c.query('insert into audit(user_id,user_name,action,entity,entity_id,detail) values ($1,$2,$3,$4,$5,$6)', [u.id, u.name, action, entity, id, detail]);
}

const readCookie = (req: Request) => (req.headers.get('cookie') || '').split(/;\s*/).find(x => x.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
export const cookie = (token: string, secure: boolean) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? DAYS * 86400 : 0}${secure ? '; Secure' : ''}`;

export async function currentUser(req: Request): Promise<User | null> {
  const t = readCookie(req);
  if (!t) return null;
  return one<User>(`select u.id,u.username,u.name,u.perms,u.must_change,u.active,u.telegram_id from sessions s join users u on u.id=s.user_id
    where s.token_hash=$1 and s.expires_at>now() and u.active`, [sha(t)]);
}
// مستخدم مسجّل وغيّر كلمة السر المؤقتة.
export async function requireUser(req: Request): Promise<User> {
  const u = await currentUser(req);
  if (!u) throw new AppError('سجّل الدخول أولاً', 401);
  if (u.must_change) throw new AppError('غيّر كلمة السر المؤقتة أولاً', 403);
  return u;
}

const uname = (s: unknown) => String(s || '').trim().toLowerCase();
async function newSession(userId: number) {
  const token = randomBytes(32).toString('base64url');
  await q('delete from sessions where expires_at<now()');
  await q(`insert into sessions(token_hash,user_id,expires_at) values ($1,$2,now()+make_interval(days=>$3))`, [sha(token), userId, DAYS]);
  return token;
}

const DUMMY = 'AAAAAAAAAAAAAAAAAAAAAA==:' + Buffer.alloc(64).toString('base64');
export async function login(username: unknown, password: unknown): Promise<string> {
  const bad = new AppError('اسم المستخدم أو كلمة السر غير صحيحة', 401);
  const u = await one(`select id,pass_hash,active,locked_until>now() as locked from users where username=$1`, [uname(username)]);
  // نحسب التجزئة حتى لو لم يوجد الاسم، فلا يكشف زمن الرد أي الأسماء موجودة.
  const ok = await checkPass(String(password || ''), u?.pass_hash || DUMMY);
  if (u?.locked) throw new AppError(`محاولات كثيرة خاطئة. حاول بعد ${LOCK_MIN} دقيقة`, 429);
  if (!u || !u.active || !ok) {
    if (u) await q(`update users set locked_until=case when failed+1>=$2 then now()+make_interval(mins=>$3) else null end,
      failed=case when failed+1>=$2 then 0 else failed+1 end where id=$1`, [u.id, MAX_FAIL, LOCK_MIN]);
    throw bad;
  }
  await q('update users set failed=0,locked_until=null where id=$1', [u.id]);
  return newSession(u.id);
}
export async function logout(req: Request) { await q('delete from sessions where token_hash=$1', [sha(readCookie(req))]); }

export const needsSetup = async () => !(await one('select 1 from users limit 1'));
// أول حساب مدير: يُنشأ مرة واحدة فقط، وبمفتاح الأدمن الحالي.
export async function setup(req: Request, b: any): Promise<string> {
  if (!isAdmin(req)) { await new Promise(r => setTimeout(r, 800)); throw new AppError('مفتاح الأدمن غير صحيح', 401); }
  goodPass(String(b.password || ''));
  const hash = await hashPass(String(b.password));
  const id = await tx(async c => {
    await c.query('lock table users in exclusive mode');
    if ((await c.query('select 1 from users limit 1')).rows.length) throw new AppError('المدير الأول موجود. سجّل الدخول', 409);
    return insertUser(c, b.username, b.name, ['admin'], hash, false);
  });
  return newSession(id);
}

async function insertUser(c: Db, username: unknown, name: unknown, perms: string[], hash: string, mustChange: boolean): Promise<number> {
  const un = uname(username), nm = String(name || '').trim();
  if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw new AppError('اسم المستخدم: من 3 إلى 30 حرفاً إنجليزياً أو رقماً');
  if (!nm) throw new AppError('اكتب اسم الموظف');
  const r = await c.query('insert into users(username,name,perms,pass_hash,must_change) values ($1,$2,$3,$4,$5) on conflict do nothing returning id', [un, nm, perms, hash, mustChange]);
  if (!r.rows.length) throw new AppError('اسم المستخدم موجود من قبل', 409);
  return r.rows[0].id;
}

export async function changeOwnPassword(req: Request, oldP: string, newP: string) {
  const u = await currentUser(req);
  if (!u) throw new AppError('سجّل الدخول أولاً', 401);
  goodPass(newP);
  if (oldP === newP) throw new AppError('اختر كلمة سر مختلفة عن الحالية');
  const h = await one<{ pass_hash: string }>('select pass_hash from users where id=$1', [u.id]);
  if (!(await checkPass(oldP, h!.pass_hash))) throw new AppError('كلمة السر الحالية غير صحيحة', 403);
  const hash = await hashPass(newP);
  await tx(async c => {
    await c.query('update users set pass_hash=$2,must_change=false where id=$1', [u.id, hash]);
    // بقية الأجهزة تخرج من الحساب.
    await c.query('delete from sessions where user_id=$1 and token_hash<>$2', [u.id, sha(readCookie(req))]);
    await log(c, u, 'password', 'user', u.id);
  });
}

const cleanPerms = (p: unknown) => (Array.isArray(p) ? p.map(String) : []).filter(x => Object.hasOwn(PERMS, x));
const tempPass = () => randomBytes(6).toString('base64url');

export async function listUsers(full: boolean) {
  return q(full ? 'select id,username,name,perms,active,must_change,telegram_id from users order by active desc,name' : 'select id,name from users where active order by name');
}

export async function userAction(me: User, b: any): Promise<{ password?: string }> {
  need(me, 'admin');
  const id = Number(b.id) || 0;
  if (b.action === 'create') {
    const password = tempPass(), hash = await hashPass(password);
    await tx(async c => { const n = await insertUser(c, b.username, b.name, cleanPerms(b.perms), hash, true); await log(c, me, 'create', 'user', n, String(b.name)); });
    return { password };
  }
  if (b.action === 'reset') {
    const password = tempPass(), hash = await hashPass(password);
    await tx(async c => {
      const r = await c.query('update users set pass_hash=$2,must_change=true,failed=0,locked_until=null where id=$1 returning name', [id, hash]);
      if (!r.rows.length) throw new AppError('الموظف غير موجود', 404);
      await c.query('delete from sessions where user_id=$1', [id]);
      await log(c, me, 'reset', 'user', id, r.rows[0].name);
    });
    return { password };
  }
  if (b.action === 'update') {
    const perms = cleanPerms(b.perms), active = b.active !== false, tg = String(b.telegram_id ?? '').trim();
    if (tg && !/^\d{4,15}$/.test(tg)) throw new AppError('رقم تليجرام أرقام فقط. يعطيه البوت بأمر /id');
    if (!String(b.name || '').trim()) throw new AppError('اكتب اسم الموظف');
    await tx(async c => {
      await c.query('lock table users in exclusive mode');
      const r = await c.query('update users set name=$2,perms=$3,active=$4,telegram_id=$5 where id=$1 returning name', [id, String(b.name).trim(), perms, active, tg || null]);
      if (!r.rows.length) throw new AppError('الموظف غير موجود', 404);
      if (!(await c.query(`select 1 from users where active and 'admin'=any(perms)`)).rows.length) throw new AppError('لا بد من بقاء مدير واحد على الأقل', 409);
      if (!active) {
        if ((await c.query('select 1 from loans where holder_id=$1 and in_at is null limit 1', [id])).rows.length) throw new AppError('في عهدته معدات لم ترجع. أرجعها قبل إيقاف الحساب', 409);
        await c.query('delete from sessions where user_id=$1', [id]);
      }
      await log(c, me, 'update', 'user', id, `${r.rows[0].name}: ${perms.join('، ') || 'موظف'}${active ? '' : ' (موقوف)'}`);
    });
    return {};
  }
  throw new AppError('طلب غير معروف');
}
