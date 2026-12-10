import { isAdmin } from '@/lib/auth';
import { describeSettings, saveSettings, canStore, FIELDS } from '@/lib/settings';
import { hasStore, saveSnapshot } from '@/lib/store';
import { runCollection } from '@/lib/run';
import type { SettingsResponse } from '@/lib/types';

// GET: حالة المفاتيح (مخفية). POST {values:{KEY: "قيمة" | null}}: حفظ أو حذف. للأدمن فقط.
const noStore = { 'cache-control': 'no-store' };
const status = () => ({ storage: hasStore(), secret: !!process.env.SETTINGS_SECRET, canSave: canStore() });

async function guard(req: Request): Promise<Response | null> {
  if (!process.env.ADMIN_KEY) return Response.json({ error: 'ADMIN_KEY غير مضبوط' }, { status: 503, headers: noStore });
  if (!isAdmin(req)) {
    await new Promise(r => setTimeout(r, 800));
    return Response.json({ error: 'unauthorized' }, { status: 401, headers: noStore });
  }
  return null;
}

export async function GET(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  const body: SettingsResponse = { ...status(), fields: await describeSettings() };
  return Response.json(body, { headers: noStore });
}

export async function POST(req: Request) {
  const denied = await guard(req);
  if (denied) return denied;
  if (!canStore()) return Response.json({ error: 'التخزين غير مفعّل بعد', ...status() }, { status: 409, headers: noStore });
  const body = await req.json().catch(() => ({}));
  const values: Record<string, string | null> = body?.values || {};
  const allowed = Object.fromEntries(Object.entries(values).filter(([k]) => FIELDS.some(f => f.key === k)));
  await saveSettings(allowed);
  // جمع فوري بعد الحفظ حتى يظهر أثر المفتاح في اللوحة مباشرة بدل انتظار الجمع الليلي.
  try { await saveSnapshot(await runCollection()); } catch {}
  const res: SettingsResponse = { ...status(), fields: await describeSettings() };
  return Response.json(res, { headers: noStore });
}
