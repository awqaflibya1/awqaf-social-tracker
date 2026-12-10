import { isAdmin } from '../lib/auth.js';
import { describeSettings, saveSettings, canStore, FIELDS } from '../lib/settings.js';
import { hasStore, saveSnapshot } from '../lib/store.js';
import { runCollection } from '../lib/run.js';

// GET: حالة المفاتيح (مخفية). POST {values:{KEY: "قيمة" | null}}: حفظ أو حذف. للأدمن فقط.
export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  if (!process.env.ADMIN_KEY) return res.status(503).json({ error: 'ADMIN_KEY غير مضبوط' });
  if (!isAdmin(req)) { await new Promise(r => setTimeout(r, 800)); return res.status(401).json({ error: 'unauthorized' }); }
  const status = { storage: hasStore(), secret: !!process.env.SETTINGS_SECRET, canSave: canStore() };
  if (req.method === 'POST') {
    if (!canStore()) return res.status(409).json({ error: 'التخزين غير مفعّل بعد', ...status });
    let body = req.body;
    if (typeof body === 'string') body = JSON.parse(body || '{}');
    const values = body?.values || {};
    const allowed = Object.fromEntries(Object.entries(values).filter(([k]) => FIELDS.some(f => f.key === k)));
    await saveSettings(allowed);
    // جمع فوري بعد الحفظ حتى يظهر أثر المفتاح في اللوحة مباشرة بدل انتظار الجمع الليلي.
    try { await saveSnapshot(await runCollection()); } catch {}
  } else if (req.method !== 'GET') return res.status(405).end();
  res.status(200).json({ ...status, fields: await describeSettings() });
}
