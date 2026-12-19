// أنواع المصادر وإعداداتها. منها تُبنى نافذة «إضافة مصدر».
const list = (key, label, ...options) => ({ key, label, type: 'list', options }); // الخيار: [القيمة، النص]
const text = (key, label, hint) => ({ key, label, type: 'text', hint, required: true });
const file = (key, label, ext, many = false) => ({ key, label, type: 'file', ext, many, required: true });
const flag = (key, label, value = false) => ({ key, label, type: 'flag', value });
const device = (key, label) => ({ key, label, type: 'device', options: [] }); // القائمة تأتي من الجهاز
const fit = list('fit', 'مكانه في الشاشة', ['full', 'ملء الشاشة'], ['corner', 'نافذة صغيرة في الزاوية'], ['half', 'نصف الشاشة']);
const end = list('end', 'لما يكمل', ['back', 'ارجع للمصدر السابق'], ['loop', 'أعده من البداية'], ['hold', 'قف على آخر صورة']);
export const EXT = { video: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v'], image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'], audio: ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'] };

export const KINDS = {
  camera: { name: 'كاميرا', hint: 'كاميرا USB أو كاميرا اللابتوب.', fields: [device('device', 'الكاميرا'), list('size', 'الدقة', ['auto', 'تلقائي'], ['3840x2160', '4K'], ['1920x1080', '1080p'], ['1280x720', '720p']), fit, flag('mirror', 'قلب الصورة كالمرآة'), flag('audio', 'أخذ الصوت من الكاميرا')] },
  capture: { name: 'كرت كابتشر', hint: 'كاميرا احترافية أو مكسر فيديو عن طريق HDMI أو SDI.', fields: [device('device', 'الكرت'), list('size', 'الدقة', ['auto', 'مثل المصدر'], ['3840x2160', '4K'], ['1920x1080', '1080p'], ['1280x720', '720p']), fit, flag('audio', 'أخذ الصوت من الكيبل', true)] },
  phone: { name: 'كاميرا هاتف', hint: 'الهاتف يولي كاميرا بدون سلك، على نفس الشبكة. تحتاج تطبيق بث يدعم SRT في الهاتف، مثل Larix Broadcaster، وتكتب فيه العنوان الذي يظهر هنا.', fields: [{ key: 'port', label: 'العنوان', type: 'address' }, fit, flag('audio', 'استعمال ميكروفون الهاتف')] },
  video: { name: 'فيديو', hint: 'مقدمة أو فاصل أو مادة مسجلة. يبدأ أول ما يخرج على الهواء.', fields: [file('path', 'الفيديو', 'video'), end, fit, flag('audio', 'تشغيل صوت الفيديو', true), flag('restart', 'يبدأ من الأول كل مرة', true)] },
  image: { name: 'صورة', hint: 'ملصق أو خلفية أو شعار. تدعم الخلفية الشفافة.', fields: [file('path', 'الصورة', 'image'), fit] },
  slides: { name: 'عرض صور', hint: 'صور تتبدل وحدها، تنفع قبل البث أو في الفواصل.', fields: [file('paths', 'الصور', 'image', true), list('every', 'مدة كل صورة', ['5', '5 ثوان'], ['10', '10 ثوان'], ['20', '20 ثانية']), list('move', 'الانتقال', ['fade', 'تلاشي'], ['slide', 'انزلاق'], ['cut', 'قطع']), flag('random', 'ترتيب عشوائي')] },
  mic: { name: 'ميكروفون', sound: true, hint: 'أي ميكروفون أو مكسر صوت موصول بالجهاز.', fields: [device('device', 'الجهاز'), list('delay', 'تأخير الصوت', ['0', 'بدون'], ['100', '100 جزء من الثانية'], ['200', '200 جزء من الثانية']), flag('clean', 'تنقية الضجيج', true), flag('level', 'موازنة المستوى تلقائياً', true)] },
  sound: { name: 'ملف صوت', sound: true, hint: 'تلاوة أو فاصل صوتي من الجهاز.', fields: [file('path', 'الملف', 'audio'), list('end', 'لما يكمل', ['hold', 'يوقف'], ['loop', 'يعاد من البداية']), flag('duck', 'خفضه لما يتكلم المتحدث', true)] },
  pc: { name: 'صوت الجهاز', sound: true, hint: 'كل ما تسمعه من اللابتوب.', fields: [device('device', 'المخرج')] },
  screen: { name: 'تصوير الشاشة', hint: 'الشاشة كاملة أو نافذة برنامج.', fields: [list('what', 'ماذا تصور', ['monitor', 'الشاشة كاملة'], ['window', 'نافذة برنامج']), device('device', 'الشاشة أو النافذة'), fit, flag('cursor', 'إظهار مؤشر الماوس', true)] },
  link: { name: 'رابط بث', hint: 'بث من جهاز ثاني أو كاميرا شبكة أو مراسل خارج المكتب.', fields: [text('url', 'الرابط', 'srt:// أو rtmp:// أو rtsp://'), list('buffer', 'مهلة الانتظار', ['1', 'ثانية واحدة'], ['2', 'ثانيتان'], ['4', '4 ثوان، للنت الضعيف']), fit, flag('audio', 'تشغيل الصوت', true)] },
  web: { name: 'صفحة ويب', soon: true, hint: 'موقع أو لوحة نتائج تظهر داخل البث.', fields: [text('url', 'الرابط', 'https://'), fit, flag('audio', 'تشغيل صوت الصفحة'), flag('restart', 'تحديث الصفحة عند الإخراج', true)] },
  text: { name: 'نص', hint: 'عنوان أو إعلان، بخط الهيئة وألوانها.', fields: [text('text', 'النص', 'اكتب النص'), list('style', 'القالب', ['title', 'عنوان كبير'], ['quote', 'نص طويل'])] },
  timer: { name: 'عداد ووقت', hint: 'عد تنازلي قبل البث، أو الساعة الآن.', fields: [list('mode', 'النوع', ['down', 'عد تنازلي بالدقائق'], ['clock', 'الساعة الآن']), { ...text('minutes', 'الدقائق', ''), required: false, value: '10' }, { ...text('title', 'العنوان', ''), required: false, value: 'يبدأ البث بعد' }] },
  still: { name: 'لقطة ثابتة', hint: 'يجمد صورة من المعاينة الحالية.', fields: [fit] },
  feed: { name: 'البث القادم', hidden: true, hint: 'ما يصل إلى السيرفر من برنامج البث.', fields: [fit, flag('audio', 'تشغيل الصوت', true)] }, // يُنشئه السيرفر وحده
};
export const GROUPS = [['صورة حية', ['camera', 'capture', 'phone']], ['ملفات', ['video', 'image', 'slides']], ['صوت', ['mic', 'sound', 'pc']], ['شاشة وروابط', ['screen', 'link', 'web']], ['إضافات', ['text', 'timer', 'still']]];

export const defaults = kind => Object.fromEntries(KINDS[kind].fields.map(f => [f.key, f.type === 'flag' ? f.value : f.type === 'list' ? f.options[0][0] : f.type === 'address' ? 9000 + Math.floor(Math.random() * 900) : f.many ? [] : f.value ?? '']));

// يرجع نص الخطأ، أو '' إن كان المصدر صالحاً.
export function problem(kind, opts) {
  const k = Object.hasOwn(KINDS, kind) && KINDS[kind];
  if (!k) return 'نوع المصدر غير معروف';
  if (k.soon) return 'هذا النوع غير متاح بعد';
  for (const f of k.fields) {
    const v = opts[f.key];
    if (f.required && (f.many ? !v?.length : !String(v ?? '').trim())) return f.type === 'file' ? `اختر ${f.label}` : `اكتب ${f.label}`;
    if (f.type === 'list' && !f.options.some(o => o[0] === v)) return `قيمة غير صحيحة: ${f.label}`;
  }
  if (kind === 'link' && !/^(srt|rtmps?|rtsp):\/\/\S+$/i.test(opts.url.trim())) return 'الرابط يبدأ بـ srt:// أو rtmp:// أو rtsp://';
  if (kind === 'web' && !/^https?:\/\/\S+$/i.test(opts.url.trim())) return 'الرابط يبدأ بـ https://';
  if (kind === 'timer' && opts.mode === 'down' && !(Number(opts.minutes) > 0 && Number(opts.minutes) <= 600)) return 'اكتب عدد الدقائق (1 إلى 600)';
  return '';
}

// موضع المؤشر 0..100 إلى ديسيبل: 75 = 0dB، و100 = ‎+10، و0 = صامت.
export const toDb = v => v <= 0 ? -100 : v >= 75 ? (v - 75) * 0.4 : -60 * (1 - v / 75) ** 1.5;
