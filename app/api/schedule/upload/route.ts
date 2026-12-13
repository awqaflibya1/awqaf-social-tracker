import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { timingSafeEqual } from 'node:crypto';

// رفع الصور والفيديو مباشرة من المتصفح إلى Blob الخاص (بدون المرور بالخادم، فلا حدّ 4.5 ميغابايت).
// هذا المسار يصدر فقط إذناً مؤقتاً للرفع، وبشرط مفتاح الأدمن (يُرسل في clientPayload).
const MAX = 500 * 1024 * 1024; // 500 ميغابايت (تليجرام وحده حدّه 50، ويُتحقق منه عند الجدولة)
const isAdmin = (k: string | null) => {
  const a = process.env.ADMIN_KEY;
  if (!a || !k) return false;
  const x = Buffer.from(k), y = Buffer.from(a);
  return x.length === y.length && timingSafeEqual(x, y);
};

export async function POST(req: Request) {
  const body = (await req.json()) as HandleUploadBody;
  try {
    const res = await handleUpload({
      body, request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!isAdmin(clientPayload)) throw new Error('unauthorized');
        if (!pathname.startsWith('schedule/media/')) throw new Error('bad path');
        return {
          allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime'],
          maximumSizeInBytes: MAX, addRandomSuffix: true, ttlDays: 60,
        };
      },
    });
    return Response.json(res);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
