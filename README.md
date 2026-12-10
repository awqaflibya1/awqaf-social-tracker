# لوحة تتبع حسابات الهيئة العامة للأوقاف والشؤون الإسلامية

- الواجهة: `public/index.html` (صفحة واحدة، عربية RTL).
- جمع البيانات: `api/collect.js` (يومياً عبر Vercel cron)، والقراءة: `api/data.js`.
- سجل الحسابات: `lib/accounts.js`.
- متغيرات البيئة: `ACCESS_KEY`, `CRON_SECRET`, واختيارياً `FB_PAGE_ID`, `FB_PAGE_TOKEN`, `YOUTUBE_API_KEY`، و`BLOB_READ_WRITE_TOKEN` لحفظ التاريخ.
