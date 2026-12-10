import { adminGuard } from '@/lib/auth';
import { loadBranding, publicBranding, updateBranding } from '@/lib/branding';
import { hasStore } from '@/lib/store';

// GET: الاسم والشعار (عام، تحتاجه شاشة الدخول). POST: تعديلها، للأدمن فقط.
// POST يقبل form-data: name، subtitle، logo (ملف)، removeLogo=1.
const noStore = { 'cache-control': 'no-store' };

export async function GET() {
  return Response.json(publicBranding(await loadBranding()), { headers: noStore });
}

export async function POST(req: Request) {
  const denied = await adminGuard(req);
  if (denied) return denied;
  if (!hasStore()) return Response.json({ error: 'التخزين غير مفعّل بعد' }, { status: 409, headers: noStore });
  const form = await req.formData().catch(() => null);
  if (!form) return Response.json({ error: 'طلب غير صالح' }, { status: 400, headers: noStore });
  const str = (k: string) => { const v = form.get(k); return typeof v === 'string' ? v : undefined; };
  const file = form.get('logo');
  try {
    const b = await updateBranding({
      name: str('name'), subtitle: str('subtitle'),
      logo: str('removeLogo') === '1' ? null : file instanceof File && file.size ? new Uint8Array(await file.arrayBuffer()) : undefined,
    });
    return Response.json(publicBranding(b), { headers: noStore });
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400, headers: noStore });
  }
}
