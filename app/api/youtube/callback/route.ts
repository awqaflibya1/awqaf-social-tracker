import { finishAuth } from '@/lib/youtube';

// عودة جوجل بعد الموافقة على ربط القناة. الـ state موقّع ولا يُنشأ إلا بمفتاح الأدمن.
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const page = (ok: boolean, msg: string) => new Response(
  `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ربط يوتيوب</title><body style="font-family:system-ui,Tahoma;background:#f4f6f5;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="background:#fff;border-radius:20px;padding:32px;max-width:440px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,.08)">
<div style="font-size:42px">${ok ? '✅' : '⚠️'}</div><h2 style="margin:8px 0">${ok ? 'تم ربط القناة' : 'لم يكتمل الربط'}</h2>
<p style="color:#555;line-height:1.7">${esc(msg)}</p><a href="/" style="display:inline-block;margin-top:8px;background:#0f4a3e;color:#fff;padding:12px 22px;border-radius:12px;text-decoration:none;font-weight:700">العودة إلى اللوحة</a>
</div></body></html>`,
  { status: ok ? 200 : 400, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.get('error')) return page(false, q.get('error') === 'access_denied' ? 'تم إلغاء الموافقة من شاشة جوجل.' : String(q.get('error')));
  try {
    const { title } = await finishAuth(q.get('code') || '', q.get('state'));
    return page(true, `صار بإمكانك الرد على تعليقات «${title}» من قسم يوتيوب في اللوحة.`);
  } catch (e) { return page(false, (e as Error).message || 'حدث خطأ'); }
}
