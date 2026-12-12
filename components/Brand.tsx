'use client';
import { useEffect } from 'react';

export interface BrandInfo { name: string; subtitle: string; logo: string | null; }
export const DEFAULT_BRAND: BrandInfo = { name: 'اللوحة الإعلامية للهيئة العامة للأوقاف والشؤون الإسلامية', subtitle: 'اللوحة الإعلامية', logo: null };

// الشعار الافتراضي: شعار الهيئة (public/brand). full = الشعار كاملاً مع اسم الهيئة، وإلا الرمز فقط.
export const DEFAULT_LOGO = '/brand/emblem.png', DEFAULT_LOGO_FULL = '/brand/logo.png', DEFAULT_LOGO_WHITE = '/brand/emblem-white.png';

// الشعار: الصورة المرفوعة من الإعدادات، أو شعار الهيئة إن لم يُرفع شعار.
// onDark: للشريط العلوي الأخضر، الرمز كاملاً بالأبيض بدون مربع خلفية.
export function BrandLogo({ brand, full, onDark }: { brand: BrandInfo; full?: boolean; onDark?: boolean }) {
  if (brand.logo) return <div className="logo"><img src={brand.logo} alt={brand.name} /></div>;
  const src = full ? DEFAULT_LOGO_FULL : onDark ? DEFAULT_LOGO_WHITE : DEFAULT_LOGO;
  return <div className={`logo def ${full ? 'full' : ''} ${onDark ? 'ondark' : ''}`}><img src={src} alt="الهيئة العامة للأوقاف والشؤون الإسلامية" /></div>;
}

// يحدّث عنوان الصفحة وأيقونة المتصفح حسب الهوية.
export function useBrandHead(brand: BrandInfo) {
  useEffect(() => {
    document.title = brand.name;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.href = brand.logo || '/icons/favicon-64.png';
  }, [brand]);
}
