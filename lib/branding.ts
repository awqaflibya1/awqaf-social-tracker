// هوية اللوحة (الاسم والشعار): تُعدّل من قسم الإعدادات وتُحفظ في Vercel Blob.
import { put, get, del } from '@vercel/blob';
import { hasStore } from './store';

export interface Branding { name: string; subtitle: string; logo: { type: string; v: number } | null; }
export const DEFAULT_BRANDING: Branding = { name: 'اللوحة الإعلامية للهيئة العامة للأوقاف والشؤون الإسلامية', subtitle: 'اللوحة الإعلامية', logo: null };
const CONFIG = 'config/branding.json', LOGO = 'branding/logo';
export const MAX_LOGO = 1024 * 1024;

let cache: Branding | null = null, cacheAt = 0;

export async function loadBranding(): Promise<Branding> {
  if (!hasStore()) return DEFAULT_BRANDING;
  if (cache && Date.now() - cacheAt < 30_000) return cache;
  try {
    const r = await get(CONFIG, { access: 'private', useCache: false });
    const saved = r?.stream ? JSON.parse(await new Response(r.stream).text()) : {};
    cache = { ...DEFAULT_BRANDING, ...saved };
  } catch { cache = DEFAULT_BRANDING; }
  cacheAt = Date.now();
  return cache!;
}

async function saveConfig(b: Branding) {
  await put(CONFIG, JSON.stringify(b), { access: 'private', contentType: 'application/json', allowOverwrite: true, addRandomSuffix: false });
  cache = b; cacheAt = Date.now();
}

// نقبل PNG و JPEG و WebP فقط، ونتحقق من محتوى الملف نفسه لا من اسمه. (SVG ممنوع لأنه قد يحمل سكربت.)
export function sniffImage(buf: Uint8Array): string | null {
  const s = (i: number, str: string) => [...str].every((c, j) => buf[i + j] === c.charCodeAt(0));
  if (buf[0] === 0x89 && s(1, 'PNG')) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (s(0, 'RIFF') && s(8, 'WEBP')) return 'image/webp';
  return null;
}

export async function updateBranding(changes: { name?: string; subtitle?: string; logo?: Uint8Array | null }): Promise<Branding> {
  const b = { ...(await loadBranding()) };
  if (changes.name !== undefined) b.name = changes.name.trim().slice(0, 40) || DEFAULT_BRANDING.name;
  if (changes.subtitle !== undefined) b.subtitle = changes.subtitle.trim().slice(0, 60) || DEFAULT_BRANDING.subtitle;
  if (changes.logo === null) {
    try { await del(LOGO); } catch {}
    b.logo = null;
  } else if (changes.logo) {
    const type = sniffImage(changes.logo);
    if (!type) throw new Error('الشعار يجب أن يكون صورة PNG أو JPG أو WebP');
    if (changes.logo.byteLength > MAX_LOGO) throw new Error('حجم الشعار أكبر من 1 ميغابايت');
    await put(LOGO, Buffer.from(changes.logo), { access: 'private', contentType: type, allowOverwrite: true, addRandomSuffix: false });
    b.logo = { type, v: Date.now() };
  }
  await saveConfig(b);
  return b;
}

export async function readLogo() {
  const r = await get(LOGO, { access: 'private', useCache: false });
  return r?.stream ? r.stream : null;
}

// ما يُرسل للمتصفح: رابط الشعار يحمل رقم نسخة حتى يتجدد فوراً عند تغييره.
export const publicBranding = (b: Branding) => ({ name: b.name, subtitle: b.subtitle, logo: b.logo ? `/api/branding/logo?v=${b.logo.v}` : null });
