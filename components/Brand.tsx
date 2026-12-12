'use client';
import { useEffect } from 'react';

export interface BrandInfo { name: string; subtitle: string; logo: string | null; }
export const DEFAULT_BRAND: BrandInfo = { name: 'متابعة الأوقاف', subtitle: 'متابعة حسابات الأوقاف', logo: null };

// الشعار الافتراضي: شعار الهيئة (public/brand). full = الشعار كاملاً مع اسم الهيئة، وإلا الرمز فقط.
export const DEFAULT_LOGO = '/brand/emblem.png', DEFAULT_LOGO_FULL = '/brand/logo.png';

// الشعار: الصورة المرفوعة من الإعدادات، أو شعار الهيئة إن لم يُرفع شعار.
export function BrandLogo({ brand, full }: { brand: BrandInfo; full?: boolean }) {
  if (brand.logo) return <div className="logo"><img src={brand.logo} alt={brand.name} /></div>;
  return <div className={`logo def ${full ? 'full' : ''}`}><img src={full ? DEFAULT_LOGO_FULL : DEFAULT_LOGO} alt="الهيئة العامة للأوقاف والشؤون الإسلامية" /></div>;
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
