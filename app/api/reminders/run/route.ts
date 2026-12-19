import { handle, ok } from '@/lib/http';
import { runReminders } from '@/lib/reminders';

// دورة التذكير بإرجاع المعدات. عامة بدون مفتاح مثل /api/schedule/run: لا ترجع أي بيانات،
// وكل تذكير يُحجز في قاعدة البيانات قبل إرساله، فتكرار الاستدعاء لا يكرر الرسائل.
export const maxDuration = 60;
export const GET = (req: Request) => handle(req, async () => { await runReminders(); return ok({ ok: true }); });
