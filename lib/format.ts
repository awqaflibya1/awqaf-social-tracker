import type { Platform, Post, Status } from './types';

// أسماء المنصات والأنواع كما تظهر في الواجهة.
export const PLAT: Record<Platform, string> = { telegram: 'تيليجرام', youtube: 'يوتيوب', facebook: 'فيسبوك', x: 'X', instagram: 'إنستغرام', website: 'الموقع' };
export const PCLS: Record<Platform, string> = { telegram: 'tg', youtube: 'yt', facebook: 'fb', x: 'x', instagram: 'ig', website: 'web' };
export const STATUS: Record<Status, string> = { official: 'رسمي', branch: 'فرع', unclear: 'غير واضح', excluded: 'مستبعد' };
export const TYPE: Record<string, string> = { text: 'نص', photo: 'صورة', album: 'ألبوم صور', video: 'فيديو', short: 'مقطع قصير', link: 'رابط', file: 'ملف', recitation: 'تلاوة', lesson: 'درس / محاضرة', reel: 'ريلز' };
export const TICON: Record<string, string> = { text: 'text', photo: 'image', album: 'album', video: 'video', short: 'short', link: 'link', file: 'file', recitation: 'mic', lesson: 'book', reel: 'short' };

export const DAY = 864e5;
export const fmt = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('ar-LY'));
export const reachOf = (p: Post): number | null => (p.views != null ? p.views : p.engagement ?? null);
export const avgOf = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const libyaDate = (t: string | number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
export const libyaHour = (t: string | number) => +new Date(t).toLocaleString('en-GB', { timeZone: 'Africa/Tripoli', hour: '2-digit', hour12: false });
export const hourLbl = (h: number | string) => `${String(h).padStart(2, '0')}:00`;
export const dateTime = (t: string) => new Date(t).toLocaleString('ar-LY', { timeZone: 'Africa/Tripoli', dateStyle: 'medium', timeStyle: 'short' });
export const cleanText = (s: string) => String(s || '').replace(/&#33;/g, '!');
