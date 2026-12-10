import { timingSafeEqual } from 'node:crypto';
const same = (a, b) => { if (!a || !b) return false; const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };

// مفتاح المشاهدة: ACCESS_KEY (أو CRON_SECRET لتشغيل الجمع اليومي).
export function authorized(req) {
  const key = process.env.ACCESS_KEY;
  const auth = req.headers['authorization'] || '';
  if (process.env.CRON_SECRET && same(auth, `Bearer ${process.env.CRON_SECRET}`)) return true;
  const q = new URL(req.url, 'http://x').searchParams.get('key');
  return !!key && (same(req.headers['x-access-key'], key) || same(auth, `Bearer ${key}`) || same(q, key));
}

// مفتاح الأدمن: ADMIN_KEY، مطلوب لقراءة أو تعديل الإعدادات. يُرسل في الترويسة فقط.
export function isAdmin(req) {
  return same(req.headers['x-admin-key'], process.env.ADMIN_KEY);
}
