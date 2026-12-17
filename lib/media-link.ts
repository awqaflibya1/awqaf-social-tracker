// رابط مباشر مؤقت لملف خاص في Blob (Presigned URL): فيسبوك وإنستغرام ويوتيوب يسحبون الملف
// من مخزن Blob مباشرة بدل المرور بدالة الخادم، فلا يتقيّد الحجم بمدة الدالة (300 ثانية)
// ولا تُحسب نقلة الملف مرتين. لو تعذّر التوقيع نرجع null ويُستخدم رابط /api/schedule/media.
import { issueSignedToken, presignUrl } from '@vercel/blob';

export async function directMediaUrl(pathname: string, hours = 6): Promise<string | null> {
  try {
    const validUntil = Date.now() + hours * 3600_000;
    const tok = await issueSignedToken({ pathname, operations: ['get'], validUntil });
    const { presignedUrl } = await presignUrl(tok, { operation: 'get', pathname, access: 'private', validUntil });
    return presignedUrl;
  } catch {
    return null;
  }
}
