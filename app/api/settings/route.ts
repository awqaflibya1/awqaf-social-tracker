import { adminGuard as guard } from '@/lib/auth';
import { describeSettings, saveSettings, canStore, FIELDS } from '@/lib/settings';
import { hasStore, saveSnapshot } from '@/lib/store';
import { runCollection } from '@/lib/run';
import { refreshPages } from '@/lib/fbpages';
import type { SettingsResponse } from '@/lib/types';

// GET: حالة المفاتيح (مخفية). POST {values:{KEY: "قيمة" | null}}: حفظ أو حذف. للأدمن فقط.
const noStore = { 'cache-control': 'no-store' };
const status = () => ({ storage: hasStore(), secret: !!process.env.SETTINGS_SECRET, canSave: canStore() });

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
  // توكن مستخدم فيسبوك جديد: نجلب منه مفاتيح كل الصفحات فوراً.
  let pages: Awaited<ReturnType<typeof refreshPages>> | undefined;
  if (allowed.FB_USER_TOKEN) pages = await refreshPages().catch(e => ({ error: String((e as Error)?.message || e) }));
  // جمع فوري بعد الحفظ حتى يظهر أثر المفتاح في اللوحة مباشرة بدل انتظار الجمع الليلي.
  try { await saveSnapshot(await runCollection()); } catch {}
  const res: SettingsResponse = { ...status(), fields: await describeSettings(), pages };
  return Response.json(res, { headers: noStore });
}
