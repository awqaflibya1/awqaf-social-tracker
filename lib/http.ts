// غلاف مشترك لمسارات أقسام العمل: أخطاء مفهومة، ومنع الطلبات القادمة من مواقع أخرى.
import { AppError } from './db';

export const noStore = { 'cache-control': 'no-store' };
export const ok = (body: unknown, headers: Record<string, string> = {}) => Response.json(body, { headers: { ...noStore, ...headers } });

export async function handle(req: Request, fn: () => Promise<Response>): Promise<Response> {
  try {
    if (req.method !== 'GET') {
      const o = req.headers.get('origin'), host = req.headers.get('x-forwarded-host') || req.headers.get('host');
      if (o && new URL(o).host !== host) throw new AppError('طلب من موقع آخر', 403);
    }
    return await fn();
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: e.status, headers: noStore });
    console.error(e);
    return Response.json({ error: 'حدث خطأ في الخادم. حاول مرة أخرى' }, { status: 500, headers: noStore });
  }
}
export const body = async (req: Request): Promise<any> => (await req.json().catch(() => null)) || {};
