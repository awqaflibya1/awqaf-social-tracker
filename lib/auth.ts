import { timingSafeEqual } from 'node:crypto';

const same = (a: string | null | undefined, b: string | null | undefined) => {
  if (!a || !b) return false;
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
};

// مفتاح المشاهدة: ACCESS_KEY (أو CRON_SECRET لتشغيل الجمع اليومي).
export function authorized(req: Request): boolean {
  const key = process.env.ACCESS_KEY;
  const auth = req.headers.get('authorization') || '';
  if (process.env.CRON_SECRET && same(auth, `Bearer ${process.env.CRON_SECRET}`)) return true;
  const q = new URL(req.url).searchParams.get('key');
  return !!key && (same(req.headers.get('x-access-key'), key) || same(auth, `Bearer ${key}`) || same(q, key));
}

// مفتاح الأدمن: ADMIN_KEY، مطلوب لقراءة أو تعديل الإعدادات. يُرسل في الترويسة فقط.
export function isAdmin(req: Request): boolean {
  return same(req.headers.get('x-admin-key'), process.env.ADMIN_KEY);
}
