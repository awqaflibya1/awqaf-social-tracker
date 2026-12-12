import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ServiceWorker } from '@/components/Install';

export const metadata: Metadata = {
  title: 'اللوحة الإعلامية للهيئة العامة للأوقاف والشؤون الإسلامية',
  description: 'لوحة تتبع حسابات الهيئة العامة للأوقاف والشؤون الإسلامية',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'اللوحة الإعلامية للهيئة العامة للأوقاف والشؤون الإسلامية', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icons/favicon-64.png', apple: '/icons/app-round-apple-180.png' },
};

export const viewport: Viewport = { themeColor: '#14574a', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}<ServiceWorker /></body>
    </html>
  );
}
