import type { Metadata } from 'next';
import { LegalPage, Arabic, English, ORG_AR, ORG_EN, APP_AR, APP_EN, SITE, UPDATED_AR, UPDATED_EN } from '@/components/Legal';

// صفحة عامة: شروط الاستخدام (مطلوبة لشاشة موافقة جوجل). عدّل التاريخ في components/Legal.tsx عند أي تغيير.
export const metadata: Metadata = {
  title: `شروط الاستخدام | Terms of Service — ${APP_AR}`,
  description: `شروط استخدام ${APP_AR}`,
  robots: { index: true, follow: true },
};

export default function Terms() {
  return (
    <LegalPage title="شروط الاستخدام" titleEn="Terms of Service">
      <Arabic>
        <h2>شروط الاستخدام</h2>
        <p className="muted">آخر تحديث: {UPDATED_AR}</p>
        <p>هذه الشروط تنظّم استخدام «{APP_AR}» على الرابط {SITE}، وهي أداة داخلية تملكها وتديرها {ORG_AR} في ليبيا.</p>

        <h3>1. من يحق له الاستخدام</h3>
        <p>اللوحة مخصّصة لموظفي الهيئة المخوّلين فقط. الدخول بمفتاح تمنحه الهيئة، وأقسام الإعدادات والنشر بمفتاح مسؤول. لا يجوز مشاركة المفاتيح مع أي شخص غير مخوّل.</p>

        <h3>2. ما تقدّمه اللوحة</h3>
        <ul>
          <li>متابعة أعداد المتابعين والتفاعل على حسابات الهيئة الرسمية.</li>
          <li>جدولة المنشورات ونشرها على حسابات الهيئة (تليجرام، يوتيوب، إنستغرام، X).</li>
          <li>قراءة تعليقات يوتيوب على قناة الهيئة والرد عليها باسم القناة.</li>
        </ul>

        <h3>3. مسؤولية المحتوى</h3>
        <p>كل ما يُنشر أو يُرد به من اللوحة يُنشر باسم الهيئة. يلتزم المستخدم بسياسات الهيئة التحريرية، وبشروط كل منصة، ومنها <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">شروط خدمة يوتيوب</a> و<a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">سياسة خصوصية جوجل</a>.</p>

        <h3>4. الاستخدام الممنوع</h3>
        <ul>
          <li>نشر محتوى مخالف للقانون أو لسياسات المنصات أو مسيء.</li>
          <li>محاولة الوصول إلى أجزاء غير مخوّل بها، أو تعطيل الخدمة، أو استخراج المفاتيح.</li>
          <li>استخدام بيانات اللوحة لأغراض غير عمل الهيئة.</li>
        </ul>

        <h3>5. الخدمات الخارجية</h3>
        <p>تعتمد اللوحة على واجهات Google/YouTube وتليجرام وMeta وX واستضافة Vercel. قد تتوقف ميزة إذا غيّرت إحدى هذه الجهات واجهتها أو سحبت الإذن، والهيئة غير مسؤولة عن ذلك.</p>

        <h3>6. الخصوصية</h3>
        <p>طريقة التعامل مع البيانات، وبيانات جوجل ويوتيوب خاصة، موضّحة في <a href="/privacy">سياسة الخصوصية</a>.</p>

        <h3>7. إخلاء المسؤولية</h3>
        <p>تُقدَّم اللوحة «كما هي» للاستخدام الداخلي. الأرقام المعروضة مأخوذة من المنصات وقد تتأخر أو تختلف قليلاً عنها.</p>

        <h3>8. الإيقاف والتعديل</h3>
        <p>للهيئة أن تعدّل اللوحة أو هذه الشروط، أو توقف وصول أي مستخدم، في أي وقت. يُنشر أي تعديل على هذه الصفحة.</p>

        <h3>9. التواصل</h3>
        <p>للاستفسار تواصل مع {ORG_AR} عبر موقعها الرسمي <a href="https://awqaf.gov.ly" target="_blank" rel="noreferrer">awqaf.gov.ly</a>.</p>
      </Arabic>

      <English>
        <h2>Terms of Service</h2>
        <p className="muted">Last updated: {UPDATED_EN}</p>
        <p>These terms govern use of the {APP_EN} at {SITE}, an internal tool owned and operated by the {ORG_EN}.</p>

        <h3>1. Who may use it</h3>
        <p>The Dashboard is for authorized Authority staff only. Sign-in requires an access key issued by the Authority; settings and publishing require an administrator key. Keys must not be shared with unauthorized people.</p>

        <h3>2. What the Dashboard does</h3>
        <ul>
          <li>Tracks follower counts and engagement on the Authority&rsquo;s official accounts.</li>
          <li>Schedules and publishes posts to the Authority&rsquo;s accounts (Telegram, YouTube, Instagram, X).</li>
          <li>Reads YouTube comments on the Authority&rsquo;s channel and replies to them as the channel.</li>
        </ul>

        <h3>3. Content responsibility</h3>
        <p>Everything published or replied from the Dashboard is published in the Authority&rsquo;s name. Users must follow the Authority&rsquo;s editorial policies and each platform&rsquo;s terms, including the{' '}
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a> and the{' '}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a>.</p>

        <h3>4. Prohibited use</h3>
        <ul>
          <li>Publishing unlawful, abusive or platform-policy-violating content.</li>
          <li>Attempting to access unauthorized areas, disrupt the service, or extract credentials.</li>
          <li>Using Dashboard data for purposes other than the Authority&rsquo;s work.</li>
        </ul>

        <h3>5. Third-party services</h3>
        <p>The Dashboard relies on the Google/YouTube, Telegram, Meta and X APIs and on Vercel hosting. A feature may stop working if one of these providers changes its API or revokes access; the Authority is not responsible for that.</p>

        <h3>6. Privacy</h3>
        <p>How data, including Google and YouTube data, is handled is described in the <a href="/privacy">Privacy Policy</a>.</p>

        <h3>7. Disclaimer</h3>
        <p>The Dashboard is provided &ldquo;as is&rdquo; for internal use. Figures shown come from the platforms and may be delayed or differ slightly.</p>

        <h3>8. Changes and suspension</h3>
        <p>The Authority may change the Dashboard or these terms, or suspend any user&rsquo;s access, at any time. Changes are published on this page.</p>

        <h3>9. Contact</h3>
        <p>For questions, contact the {ORG_EN} through its official website <a href="https://awqaf.gov.ly" target="_blank" rel="noreferrer">awqaf.gov.ly</a>.</p>
      </English>
    </LegalPage>
  );
}
