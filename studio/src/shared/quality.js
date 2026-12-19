// دقة كل مخرج وسرعته (kb/s). لكل منصة وللتسجيل اختيار مستقل.
export const SIZES = [['480', '480p'], ['720', '720p'], ['1080', '1080p'], ['1440', '2K'], ['2160', '4K']];
export const USUAL = { 480: 1200, 720: 3000, 1080: 6000, 1440: 15000, 2160: 30000 };
export const MIN = 300, MAX = 80000;
// أعلى ما تعرضه المنصة. إرسال أكثر منه نت ضائع.
export const CAP = { facebook: 1080, tiktok: 1080, instagram: 1080 };
export const isSize = v => SIZES.some(s => s[0] === String(v));
export const kbps = (v, size) => { const n = Math.round(Number(v)); return n > 0 ? Math.max(MIN, Math.min(MAX, n)) : USUAL[size]; };
