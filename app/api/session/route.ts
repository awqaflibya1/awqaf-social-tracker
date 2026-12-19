import { hasDb, AppError } from '@/lib/db';
import { body, handle, ok } from '@/lib/http';
import { changeOwnPassword, cookie, currentUser, login, logout, needsSetup, setup } from '@/lib/users';

// دخول الموظف. GET: من المستخدم الحالي. POST {action}: login | logout | password | setup (أول مدير، بمفتاح الأدمن).
const secure = (req: Request) => (req.headers.get('x-forwarded-proto') || new URL(req.url).protocol).startsWith('https');
export const GET = (req: Request) => handle(req, async () => {
  if (!hasDb()) return ok({ enabled: false, user: null });
  const user = await currentUser(req);
  return ok({ enabled: true, user, setup: user ? false : await needsSetup() });
});
export const POST = (req: Request) => handle(req, async () => {
  const b = await body(req);
  if (b.action === 'login') return ok({ ok: true }, { 'set-cookie': cookie(await login(b.username, b.password), secure(req)) });
  if (b.action === 'setup') return ok({ ok: true }, { 'set-cookie': cookie(await setup(req, b), secure(req)) });
  if (b.action === 'logout') { await logout(req); return ok({ ok: true }, { 'set-cookie': cookie('', secure(req)) }); }
  if (b.action === 'password') { await changeOwnPassword(req, String(b.old || ''), String(b.password || '')); return ok({ ok: true }); }
  throw new AppError('طلب غير معروف');
});
