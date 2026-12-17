import Link from 'next/link';

// إطار الصفحات العامة (سياسة الخصوصية، شروط الاستخدام): لا تحتاج مفتاح دخول.
// جوجل تطلب رابطيهما في شاشة الموافقة (Google Auth Platform > Branding).
export const ORG_AR = 'الهيئة العامة للأوقاف والشؤون الإسلامية';
export const ORG_EN = 'General Authority of Awqaf and Islamic Affairs (Libya)';
export const APP_AR = 'اللوحة الإعلامية للهيئة العامة للأوقاف والشؤون الإسلامية';
export const APP_EN = 'Awqaf Media Dashboard';
export const SITE = 'https://awqaf-social-tracker.vercel.app';
export const UPDATED_AR = '17 ديسمبر 2026', UPDATED_EN = 'December 17, 2026';

export function LegalPage({ title, titleEn, children }: { title: string; titleEn: string; children: React.ReactNode }) {
  return (
    <div className="legal">
      <header className="appbar">
        <div className="logo def ondark"><img src="/brand/emblem-white.png" alt={ORG_AR} /></div>
        <div className="t"><h1>{title}</h1><small>{APP_AR}</small></div>
      </header>
      <main className="legal-wrap">
        <nav className="legal-nav">
          <Link href="/">الدخول إلى اللوحة</Link>
          <Link href="/privacy">سياسة الخصوصية</Link>
          <Link href="/terms">شروط الاستخدام</Link>
          <a href="#en" lang="en">English: {titleEn}</a>
        </nav>
        {children}
      </main>
    </div>
  );
}

// قسم إنجليزي داخل الصفحة (لمراجعي جوجل).
export function English({ children }: { children: React.ReactNode }) {
  return <article className="card legal-doc" id="en" lang="en" dir="ltr">{children}</article>;
}

export function Arabic({ children }: { children: React.ReactNode }) {
  return <article className="card legal-doc">{children}</article>;
}

// روابط الصفحات العامة أسفل شاشة الدخول.
export function LegalLinks() {
  return (
    <p className="legal-links">
      <Link href="/privacy">سياسة الخصوصية</Link>
      <span>·</span>
      <Link href="/terms">شروط الاستخدام</Link>
    </p>
  );
}
