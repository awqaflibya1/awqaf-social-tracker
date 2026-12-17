// اكتشاف حساب إنستغرام المربوط بصفحة فيسبوك (يُستعمل في الجمع اليومي، وقسم التعليقات، والنشر).
// إن لم يرجعه فيسبوك فالسبب غالباً أن المفتاح أُنشئ بدون صلاحية instagram_basic
// أو بدون اختيار الحساب في نافذة الموافقة، حتى لو كان الحساب مربوطاً فعلاً.
export const IG_NOT_FOUND = 'لم يُرجع فيسبوك حساب إنستغرام مع مفتاح الصفحة. إن كان awqaf_ly مربوطاً بالصفحة فالمفتاح أُنشئ غالباً بدون صلاحية instagram_basic أو بدون اختيار الحساب في نافذة الموافقة: أعد إنشاء المفتاح واحفظه في الإعدادات';

export async function linkedInstagram(base: string, pageId: string, token: string): Promise<string> {
  const q = new URLSearchParams({ fields: 'instagram_business_account,connected_instagram_account', access_token: token });
  const pg = await (await fetch(`${base}/${pageId}?${q}`, { cache: 'no-store' })).json().catch(() => ({}));
  if (pg.error) throw new Error(pg.error.message || 'خطأ من فيسبوك');
  const id = pg.instagram_business_account?.id || pg.connected_instagram_account?.id;
  if (!id) throw new Error(IG_NOT_FOUND);
  return id;
}
