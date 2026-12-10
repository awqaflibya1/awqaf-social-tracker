'use client';
import { useEffect } from 'react';
import { Icon } from './Icon';

export interface BrandInfo { name: string; subtitle: string; logo: string | null; }
export const DEFAULT_BRAND: BrandInfo = { name: 'متابعة الأوقاف', subtitle: 'متابعة حسابات الأوقاف', logo: null };

// الشعار: الصورة المرفوعة من الإعدادات، أو أيقونة الهلال إن لم يُرفع شعار.
export function BrandLogo({ brand }: { brand: BrandInfo }) {
  return <div className="logo">{brand.logo ? <img src={brand.logo} alt={brand.name} /> : <Icon name="moon" />}</div>;
}

// يحدّث عنوان الصفحة وأيقونة المتصفح حسب الهوية.
export function useBrandHead(brand: BrandInfo) {
  useEffect(() => {
    document.title = brand.name;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (brand.logo) {
      if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
      link.href = brand.logo;
    } else link?.remove();
  }, [brand]);
}
