import type { Metadata } from 'next';
import { LegalPage, Arabic, English, ORG_AR, ORG_EN, APP_AR, APP_EN, SITE, UPDATED_AR, UPDATED_EN } from '@/components/Legal';

// صفحة عامة: سياسة الخصوصية (مطلوبة لشاشة موافقة جوجل). عدّل التاريخ في components/Legal.tsx عند أي تغيير.
export const metadata: Metadata = {
  title: `سياسة الخصوصية | Privacy Policy — ${APP_AR}`,
  description: `سياسة الخصوصية لـ${APP_AR} واستخدام بيانات جوجل ويوتيوب`,
  robots: { index: true, follow: true },
};

export default function Privacy() {
  return (
    <LegalPage title="سياسة الخصوصية" titleEn="Privacy Policy">
      <Arabic>
        <h2>سياسة الخصوصية</h2>
        <p className="muted">آخر تحديث: {UPDATED_AR}</p>
        <p>
          «{APP_AR}» (ويُشار إليها هنا بـ«اللوحة») أداة داخلية تديرها {ORG_AR} في ليبيا، على الرابط {SITE}.
          تستخدمها إدارة الإعلام في الهيئة لمتابعة حسابات الهيئة الرسمية على مواقع التواصل، وجدولة منشوراتها، والرد على التعليقات.
          اللوحة ليست خدمة للجمهور، ولا يدخلها إلا موظفو الهيئة المخوّلون بمفتاح دخول.
        </p>

        <h3>1. البيانات التي نجمعها</h3>
        <ul>
          <li><b>بيانات عامة لحسابات الهيئة</b>: أعداد المتابعين والمشتركين، وعدد المشاهدات والتفاعل على منشورات الهيئة وفيديوهاتها، كما تظهر علناً على تليجرام ويوتيوب وفيسبوك وإنستغرام وX.</li>
          <li><b>بيانات يوتيوب عبر حساب جوجل</b>: عندما يربط مسؤول الهيئة قناة يوتيوب الرسمية باللوحة، نقرأ قائمة فيديوهات القناة وإحصاءاتها، والتعليقات المنشورة عليها (اسم المعلّق العام وصورته ونص التعليق كما يعرضها يوتيوب).</li>
          <li><b>بيانات فيسبوك وإنستغرام عبر مفتاح صفحة الهيئة</b>: منشورات صفحة الهيئة وحسابها على إنستغرام وإحصاءاتها، والتعليقات عليها (اسم المعلّق العام أو اسم المستخدم ونص التعليق كما تعرضها Meta). لا تُحفظ التعليقات، بل تُعرض عند فتحها فقط.</li>
          <li><b>محتوى ينشئه موظفو الهيئة</b>: نصوص المنشورات المجدولة والصور والفيديوهات المرفوعة للنشر، والردود التي يكتبونها على التعليقات.</li>
          <li><b>مفاتيح الربط</b>: مفاتيح واجهات المنصات، ومفتاح التحديث (refresh token) الذي يمنحه جوجل عند ربط القناة.</li>
        </ul>
        <p>لا نجمع بيانات شخصية عن زوار اللوحة، ولا نستخدم ملفات تتبّع إعلانية أو أدوات تحليل من أطراف خارجية.</p>

        <h3>2. كيف نستخدم بيانات جوجل ويوتيوب</h3>
        <p>تطلب اللوحة صلاحية <code>youtube.force-ssl</code> على قناة الهيئة فقط، وتستخدمها لهذه الأغراض وحدها:</p>
        <ul>
          <li>عرض فيديوهات القناة وإحصاءاتها داخل اللوحة.</li>
          <li>قراءة التعليقات على فيديوهات القناة وعرضها لفريق الإعلام.</li>
          <li>نشر رد باسم القناة على تعليق، فقط عندما يكتبه موظف مخوّل ويضغط «إرسال».</li>
          <li>رفع فيديو جدوله موظف مخوّل على القناة في الموعد الذي حدده.</li>
          <li>إنشاء بث مباشر على القناة وإنهاؤه، عندما يطلبه موظف مخوّل من قسم البث المباشر.</li>
        </ul>
        <p>لا تنشر اللوحة ولا تحذف ولا تعدّل أي شيء على القناة من تلقاء نفسها، بل بطلب صريح من موظف مخوّل فقط.</p>
        <p>وبالمثل على فيسبوك وإنستغرام: تستخدم اللوحة مفتاح صفحة الهيئة فقط لعرض المنشورات وإحصاءاتها وتعليقاتها، ولنشر منشور مجدول أو رد على تعليق عندما يطلب ذلك موظف مخوّل.</p>

        <h3>3. الالتزام بسياسة جوجل (الاستخدام المحدود)</h3>
        <p>
          استخدام اللوحة للمعلومات التي تتلقاها من واجهات Google ونقلها إلى أي تطبيق آخر يلتزم
          بـ<a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">سياسة بيانات مستخدمي خدمات Google API</a>،
          بما فيها متطلبات الاستخدام المحدود (Limited Use). وبالتحديد:
        </p>
        <ul>
          <li>نستخدم بيانات جوجل فقط لتقديم ميزات اللوحة الظاهرة للمستخدم والموصوفة أعلاه.</li>
          <li>لا نبيع بيانات جوجل، ولا ننقلها لأي طرف ثالث، إلا عند الضرورة لتشغيل الخدمة أو الالتزام بالقانون.</li>
          <li>لا نستخدمها للإعلانات، ولا لتحديد الجدارة الائتمانية، ولا لتدريب نماذج الذكاء الاصطناعي.</li>
          <li>لا يقرأ أي شخص هذه البيانات إلا موظفو الهيئة المخوّلون لأداء عملهم، أو عند الحاجة للأمان أو الالتزام بالقانون.</li>
        </ul>

        <h3>4. التخزين والحماية</h3>
        <ul>
          <li>مفتاح التحديث من جوجل وكل مفاتيح المنصات تُحفظ <b>مشفّرة</b> (AES-256-GCM) في مخزن خاص على Vercel، ولا تظهر في الواجهة ولا في الكود.</li>
          <li>التعليقات وقوائم الفيديو تُجلب من يوتيوب عند فتحها ولا تُخزَّن بشكل دائم.</li>
          <li>اللقطات اليومية لأعداد المتابعين تُحفظ لعرض النمو، وهي أرقام عامة لحسابات الهيئة فقط.</li>
          <li>كل الاتصالات عبر HTTPS، والدخول إلى اللوحة محمي بمفتاح، وأقسام الإعدادات والنشر محمية بمفتاح مسؤول منفصل.</li>
        </ul>

        <h3>5. المشاركة مع أطراف أخرى</h3>
        <p>لا نشارك أي بيانات مع أي جهة. البيانات تمرّ فقط عبر مزوّدي التشغيل اللازمين: Vercel (الاستضافة والتخزين)، وواجهات المنصات نفسها (Google/YouTube، تليجرام، Meta، X) عند القراءة منها أو النشر عليها.</p>

        <h3>6. الاحتفاظ والحذف وسحب الإذن</h3>
        <ul>
          <li>يمكن فصل القناة في أي وقت من صفحة أذونات حساب جوجل: <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>، فيتوقف وصول اللوحة فوراً.</li>
          <li>يستطيع مسؤول اللوحة فصل القناة من زر «فصل الربط» في قسم يوتيوب، فيُحذف مفتاح الربط المحفوظ فوراً.</li>
          <li>عند حذف منشور مجدول من اللوحة يُحذف معه ملفه المرفوع من المخزن.</li>
        </ul>

        <h3>7. التواصل</h3>
        <p>لأي سؤال عن هذه السياسة أو طلب حذف بيانات، تواصل مع {ORG_AR} عبر موقعها الرسمي <a href="https://awqaf.gov.ly" target="_blank" rel="noreferrer">awqaf.gov.ly</a> أو صفحاتها الرسمية.</p>

        <h3>8. التعديلات</h3>
        <p>قد نحدّث هذه السياسة، ويُنشر أي تعديل على هذه الصفحة مع تاريخ آخر تحديث.</p>
      </Arabic>

      <English>
        <h2>Privacy Policy</h2>
        <p className="muted">Last updated: {UPDATED_EN}</p>
        <p>
          The {APP_EN} (the &ldquo;Dashboard&rdquo;, {SITE}) is an internal tool operated by the {ORG_EN}.
          The Authority&rsquo;s media team uses it to monitor the Authority&rsquo;s official social media accounts, schedule posts, and reply to comments.
          It is not a public service; only authorized Authority staff with an access key can sign in.
        </p>

        <h3>1. Data we collect</h3>
        <ul>
          <li><b>Public data of the Authority&rsquo;s accounts</b>: follower/subscriber counts, views and engagement on the Authority&rsquo;s own posts and videos, as publicly shown on Telegram, YouTube, Facebook, Instagram and X.</li>
          <li><b>YouTube data via Google sign-in</b>: when an Authority administrator connects the official YouTube channel, we read the channel&rsquo;s video list and statistics, and the comments posted on those videos (the commenter&rsquo;s public display name, avatar and comment text, as YouTube shows them).</li>
          <li><b>Facebook and Instagram data via the Authority&rsquo;s Page token</b>: posts of the Authority&rsquo;s Page and Instagram account with their insights, and the comments on them (the commenter&rsquo;s public name or username and comment text, as Meta shows them). Comments are not stored; they are shown only when opened.</li>
          <li><b>Content created by staff</b>: scheduled post text, images and videos uploaded for publishing, and replies staff write to comments.</li>
          <li><b>Connection credentials</b>: platform API keys and the OAuth refresh token Google issues when the channel is connected.</li>
        </ul>
        <p>We do not collect personal data about visitors, and we use no advertising cookies or third-party analytics.</p>

        <h3>2. How we use Google / YouTube data</h3>
        <p>The Dashboard requests the <code>https://www.googleapis.com/auth/youtube.force-ssl</code> scope for the Authority&rsquo;s own channel only, and uses it solely to:</p>
        <ul>
          <li>display the channel&rsquo;s videos and statistics inside the Dashboard;</li>
          <li>read comments on the channel&rsquo;s videos and show them to the media team;</li>
          <li>post a reply as the channel to a comment, only when an authorized staff member writes it and presses &ldquo;Send&rdquo;;</li>
          <li>upload a video that an authorized staff member scheduled, at the time they chose;</li>
          <li>create and end a live broadcast on the channel, when an authorized staff member requests it from the Live section.</li>
        </ul>
        <p>The Dashboard never posts, deletes or modifies anything on the channel on its own; every write action is an explicit request by an authorized staff member.</p>
        <p>Likewise on Facebook and Instagram: the Dashboard uses the Authority&rsquo;s Page token only to show posts, their insights and comments, and to publish a scheduled post or a reply to a comment when an authorized staff member requests it.</p>

        <h3>3. Google API Services User Data Policy (Limited Use)</h3>
        <p>
          The Dashboard&rsquo;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>,
          including the Limited Use requirements. In particular:
        </p>
        <ul>
          <li>We use Google user data only to provide the user-facing features described above.</li>
          <li>We do not sell Google user data, and do not transfer it to third parties except as necessary to provide the service or to comply with applicable law.</li>
          <li>We do not use it for advertising, to determine creditworthiness, or to train AI/ML models.</li>
          <li>No human reads this data except authorized Authority staff in the course of their work, or where needed for security or legal compliance.</li>
        </ul>

        <h3>4. Storage and security</h3>
        <ul>
          <li>The Google refresh token and all platform keys are stored <b>encrypted</b> (AES-256-GCM) in a private Vercel storage bucket and are never shown in the interface or source code.</li>
          <li>Comments and video lists are fetched from YouTube on demand and are not stored permanently.</li>
          <li>Daily follower-count snapshots are kept to show growth; they contain only public numbers for the Authority&rsquo;s own accounts.</li>
          <li>All traffic uses HTTPS; Dashboard access requires a key, and settings/publishing require a separate administrator key.</li>
        </ul>

        <h3>5. Sharing</h3>
        <p>We do not share data with anyone. Data only passes through the providers required to run the service: Vercel (hosting and storage) and the platforms&rsquo; own APIs (Google/YouTube, Telegram, Meta, X) when reading from or publishing to them.</p>

        <h3>6. Retention, deletion and revoking access</h3>
        <ul>
          <li>You can disconnect the channel at any time from your Google Account permissions page: <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">myaccount.google.com/permissions</a>. The Dashboard&rsquo;s access stops immediately.</li>
          <li>An administrator can press &ldquo;Disconnect&rdquo; in the Dashboard&rsquo;s YouTube section, which deletes the stored token immediately.</li>
          <li>When a scheduled post is deleted from the Dashboard, its uploaded media file is deleted from storage too.</li>
        </ul>

        <h3>7. Contact</h3>
        <p>For questions about this policy or data deletion requests, contact the {ORG_EN} through its official website <a href="https://awqaf.gov.ly" target="_blank" rel="noreferrer">awqaf.gov.ly</a> or its official pages.</p>

        <h3>8. Changes</h3>
        <p>We may update this policy; any change is published on this page with a new &ldquo;Last updated&rdquo; date.</p>
      </English>
    </LegalPage>
  );
}
