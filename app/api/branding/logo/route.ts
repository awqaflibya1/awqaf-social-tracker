import { loadBranding, readLogo } from '@/lib/branding';

// يعرض الشعار المخزّن في Blob الخاص. الرابط يحمل ?v= فيُخزَّن مؤقتاً بأمان.
export async function GET() {
  const b = await loadBranding();
  const stream = b.logo ? await readLogo().catch(() => null) : null;
  if (!b.logo || !stream) return new Response('not found', { status: 404 });
  return new Response(stream, { headers: {
    'content-type': b.logo.type, 'x-content-type-options': 'nosniff',
    'cache-control': 'public, max-age=31536000, immutable',
  } });
}
