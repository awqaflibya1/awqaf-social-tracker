# حزمة الخادم المخصص

كل ما يلزم لتشغيل المنظومة على جهاز واحد: اللوحة، قاعدة البيانات، النسخ الاحتياطي اليومي، والمواعيد.
يكفي نقل المشروع إلى أي جهاز فيه Docker، وملف `.env`، وآخر نسخة احتياطية.

## التشغيل
```bash
git clone https://github.com/awqaflibya1/awqaf-social-tracker.git
cd awqaf-social-tracker/server
cp .env.example .env      # ثم املأ القيم
docker compose up -d --build
```
افتح `http://عنوان-الجهاز:3000`، ثم قسم «الموظفون» لإنشاء حساب المدير الأول بمفتاح الأدمن.

**المواعيد متوقفة عمداً.** ما دامت نسخة Vercel تنشر المجدول، فتشغيلها هنا أيضاً قد ينشر المنشور مرتين.
عند النقل النهائي: أوقف `.github/workflows/schedule.yml` وcron في `vercel.json`، ثم:
```bash
docker compose --profile jobs up -d
```

## التحديث
```bash
git pull && docker compose up -d --build
```

## النسخ الاحتياطي والاسترجاع
نسخة كل يوم في `BACKUP_DIR` باسم `awqaf-التاريخ.dump`. انقل نسخة منها خارج الجهاز بانتظام.

الاسترجاع **يستبدل** البيانات الحالية:
```bash
docker compose stop app
docker compose exec -T db pg_restore -U awqaf -d awqaf --clean --if-exists --single-transaction < backups/awqaf-2026-12-19.dump
docker compose start app
```

## ما لا تشمله الحزمة بعد
- ملفات الجدولة واللقطات اليومية والإعدادات ما زالت في Vercel Blob، فالخادم يحتاج الإنترنت و`BLOB_READ_WRITE_TOKEN`.
- الدخول من خارج شبكة المكتب يحتاج HTTPS (مثل Caddy في `bot/`). لا تفتح المنفذ 3000 للإنترنت مباشرة.
- خادم بوت تليجرام في مجلد `bot/` وله ملف تشغيل خاص به.
