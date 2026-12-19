// قاعدة البيانات (PostgreSQL): الموظفون والمهام والمخزن. العنوان في DATABASE_URL.
// بدون DATABASE_URL تبقى بقية اللوحة تعمل كما هي، وتظهر أقسام العمل «غير مفعّلة».
// الجداول تُنشأ وتُحدَّث تلقائياً من lib/migrations.ts عند أول طلب.
import { Pool, types, type PoolClient } from 'pg';
import { MIGRATIONS } from './migrations';

types.setTypeParser(1082, v => v); // date يبقى نصاً YYYY-MM-DD بدون تحويل توقيت

export const hasDb = () => !!process.env.DATABASE_URL;

export class AppError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const g = globalThis as unknown as { awqafPool?: Pool; awqafReady?: Promise<void> };
function pool(): Pool {
  if (!hasDb()) throw new AppError('قاعدة البيانات غير مفعّلة. أضف DATABASE_URL', 503);
  if (!g.awqafPool) {
    g.awqafPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 10_000 });
    g.awqafPool.on('error', e => console.error('db pool', e.message));
  }
  return g.awqafPool;
}

async function migrate() {
  const c = await pool().connect();
  try {
    await c.query('begin');
    await c.query('select pg_advisory_xact_lock(7314001)'); // نسختان تعملان معاً لا تحدّثان الجداول في الوقت نفسه
    await c.query('create table if not exists schema_version(version int primary key, at timestamptz not null default now())');
    const { rows } = await c.query('select coalesce(max(version),0)::int v from schema_version');
    for (let i = rows[0].v; i < MIGRATIONS.length; i++) {
      await c.query(MIGRATIONS[i]);
      await c.query('insert into schema_version(version) values ($1)', [i + 1]);
    }
    await c.query('commit');
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; }
  finally { c.release(); }
}
const ready = () => (g.awqafReady ??= migrate().catch(e => { g.awqafReady = undefined; throw e; }));

export type Db = Pick<PoolClient, 'query'>;
export async function q<T = any>(sql: string, args: unknown[] = []): Promise<T[]> {
  await ready();
  return (await pool().query(sql, args)).rows as T[];
}
export async function one<T = any>(sql: string, args: unknown[] = []): Promise<T | null> {
  return (await q<T>(sql, args))[0] ?? null;
}

// عملية كاملة أو لا شيء: أي خطأ داخل fn يلغي كل ما كُتب.
export async function tx<T>(fn: (c: Db) => Promise<T>): Promise<T> {
  await ready();
  const c = await pool().connect();
  try {
    await c.query('begin');
    const out = await fn(c);
    await c.query('commit');
    return out;
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; }
  finally { c.release(); }
}

// تاريخ اليوم بتوقيت ليبيا.
export const today = (plus = 0) => new Date(Date.now() + plus * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
