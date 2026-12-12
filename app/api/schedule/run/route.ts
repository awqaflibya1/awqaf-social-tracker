import { hasStore } from '@/lib/store';
import { runDue } from '@/lib/schedule';

// دورة النشر: تنشر كل منشور حان وقته ثم تتوقف. عامة بدون مفتاح عمداً:
// لا ترجع أي محتوى، ولا تنشر إلا ما جدوله الأدمن، فتشغيلها أكثر من مرة لا يضر.
// يستدعيها GitHub Actions كل 15 دقيقة (.github/workflows/schedule.yml)، واللوحة كل دقيقة وهي مفتوحة على قسم الجدولة.
export const maxDuration = 300;
export async function GET(req: Request) {
  if (!hasStore()) return Response.json({ ok: false }, { status: 503 });
  const origin = process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : new URL(req.url).origin;
  const r = await runDue(origin);
  return Response.json({ ok: true, due: r.due }, { headers: { 'cache-control': 'no-store' } });
}
export const POST = GET;
