// رفع الملفات الكبيرة من المتصفح إلى Blob على أجزاء كبيرة (64 ميغابايت) بدل 8 في upload().
// السبب: كل جزء عملية مستقلة، وخطة Vercel المجانية تسمح بـ2,000 عملية رفع شهرياً،
// فملف 5 غيغابايت = 80 جزءاً بدل 640. كل جزء يُعاد حتى 3 مرات لو انقطع الاتصال.
import { completeMultipartUpload, createMultipartUpload, uploadPart } from '@vercel/blob/client';
import type { Part } from '@vercel/blob';

const PART = 64 * 1024 * 1024;

export async function bigUpload(pathname: string, file: File, o: { admin: string; handleUploadUrl: string; onProgress: (pct: number) => void }) {
  const r = await fetch(o.handleUploadUrl, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'blob.generate-client-token', payload: { pathname, clientPayload: o.admin, multipart: true } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.clientToken) throw new Error(j.error || 'تعذّر بدء الرفع');
  const token: string = j.clientToken;
  const common = { access: 'private' as const, token, contentType: file.type };
  const { key, uploadId } = await createMultipartUpload(pathname, common);
  const total = Math.ceil(file.size / PART);
  const loaded = new Array<number>(total).fill(0);
  const report = () => o.onProgress(Math.min(99, Math.round((loaded.reduce((a, b) => a + b, 0) / file.size) * 100)));
  const parts: Part[] = [];
  let next = 0;
  const worker = async () => {
    while (next < total) {
      const i = next++;
      const body = file.slice(i * PART, Math.min((i + 1) * PART, file.size));
      for (let attempt = 1; ; attempt++) {
        try {
          parts[i] = await uploadPart(pathname, body, {
            ...common, key, uploadId, partNumber: i + 1,
            onUploadProgress: e => { loaded[i] = e.loaded; report(); },
          });
          break;
        } catch (e) {
          if (attempt >= 3) throw e;
          loaded[i] = 0;
          await new Promise(res => setTimeout(res, 2000 * attempt));
        }
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const blob = await completeMultipartUpload(pathname, parts, { ...common, key, uploadId });
  o.onProgress(100);
  return blob;
}
