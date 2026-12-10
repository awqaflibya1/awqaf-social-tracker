import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'متابعة الأوقاف',
  description: 'لوحة تتبع حسابات الهيئة العامة للأوقاف والشؤون الإسلامية',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'متابعة الأوقاف' },
};

export const viewport: Viewport = { themeColor: '#14574a', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
