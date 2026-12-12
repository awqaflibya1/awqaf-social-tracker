// ملف التطبيق (PWA): يسمح بتثبيت اللوحة على الكمبيوتر أو الجوال وفتحها في نافذة مستقلة بدون حواف المتصفح.
import type { MetadataRoute } from 'next';
import { loadBranding } from '@/lib/branding';

export const dynamic = 'force-dynamic';

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const b = await loadBranding();
  return {
    id: '/',
    name: b.name,
    // الاسم القصير تحت أيقونة التطبيق: الاسم الافتراضي الطويل لا يتسع، فنختصره.
    short_name: b.name.startsWith('اللوحة الإعلامية') ? 'اللوحة الإعلامية' : b.name,
    description: b.subtitle,
    lang: 'ar',
    dir: 'rtl',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0f4a3e',
    theme_color: '#14574a',
    icons: [
      { src: '/icons/app-round-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/app-round-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/app-round-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
