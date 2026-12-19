// نصوص رسائل بوت تليجرام في المجموعة: نتيجة كل منشور، قائمة الجدولة، آخر المنشورات، والملخص اليومي.
// نص عادي بدون تنسيق (حتى لا يكسر أي رمز في المنشور الرسالة).
import { ACCOUNTS } from './accounts';
import { PLAT, dateTime, fmt, cleanText } from './format';
import type { SchedPlatform, ScheduledPost, Snapshot } from './types';

const PL: Record<SchedPlatform, string> = { telegram: 'تليجرام', facebook: 'فيسبوك', youtube: 'يوتيوب', instagram: 'إنستغرام', x: 'X' };
const cut = (s: string, n: number) => { const t = cleanText(s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
const head = (p: ScheduledPost) => cut(p.title || p.text || p.media?.name || 'منشور', 90);

export function postSummary(p: ScheduledPost): string {
  const icon = p.status === 'done' ? '✅' : p.status === 'partial' ? '⚠️' : p.status === 'failed' ? '❌' : '⏳';
  const word = p.status === 'done' ? 'نُشر' : p.status === 'partial' ? 'نُشر جزئياً' : p.status === 'failed' ? 'فشل النشر' : 'قيد النشر';
  const lines = [`${icon} ${word}: ${head(p)}`];
  for (const k of p.platforms) {
    const r = p.results[k];
    if (r?.ok) lines.push(`• ${PL[k]}: ${r.url || 'تم'}${r.warn ? ` (⚠️ ${cut(r.warn, 160)})` : ''}`);
    else if (r?.pending) lines.push(`• ${PL[k]}: جارٍ الرفع…`);
    else if (r?.error) lines.push(`• ${PL[k]}: ✗ ${cut(r.error, 160)}`);
    else lines.push(`• ${PL[k]}: في الانتظار`);
  }
  return lines.join('\n');
}

export function queueText(posts: ScheduledPost[]): string {
  const drafts = posts.filter(p => p.status === 'draft');
  const up = posts.filter(p => p.status === 'scheduled' || p.status === 'sending').sort((a, b) => a.at.localeCompare(b.at));
  const out: string[] = [];
  out.push(up.length ? `🗓 المجدولة (${fmt(up.length)}):` : '🗓 لا توجد منشورات مجدولة.');
  for (const p of up.slice(0, 15)) out.push(`• ${dateTime(p.at)} — ${head(p)} [${p.platforms.map(k => PL[k]).join('، ')}]`);
  if (drafts.length) {
    out.push('', `📝 مسودات من البوت (${fmt(drafts.length)}):`);
    for (const p of drafts.slice(0, 10)) out.push(`• ${head(p)}`);
  }
  return out.join('\n');
}

// آخر المنشورات في حسابات الهيئة من آخر جمع للبيانات.
export function latestText(snap: Snapshot | null, n = 10): string {
  if (!snap) return 'لا توجد بيانات بعد.';
  const all = ACCOUNTS.flatMap(a => (snap.accounts[a.id]?.posts || []).map(p => ({ a, p })))
    .filter(x => x.p.date).sort((x, y) => y.p.date!.localeCompare(x.p.date!)).slice(0, n);
  if (!all.length) return 'لا توجد منشورات في آخر جمع للبيانات.';
  return ['📰 آخر المنشورات:', ...all.map(({ a, p }) =>
    `• ${PLAT[a.platform]} — ${cut(p.text || 'بدون نص', 80)}${p.views != null ? ` (👁 ${fmt(p.views)})` : ''}\n  ${p.url}`)].join('\n');
}

// الملخص اليومي: المنشورات التي ظهرت اليوم ولم تكن في جمع الأمس، ومجموع المتابعين.
export function dailyDigest(snap: Snapshot, prev: Snapshot | null): string {
  const seen = new Set(prev ? Object.values(prev.accounts).flatMap(r => (r.posts || []).map(p => p.url)) : []);
  const fresh = ACCOUNTS.flatMap(a => (snap.accounts[a.id]?.posts || []).filter(p => !seen.has(p.url)).map(p => ({ a, p })))
    .sort((x, y) => (y.p.date || '').localeCompare(x.p.date || ''));
  const total = Object.values(snap.accounts).reduce((s, r) => s + (r.followers || 0), 0);
  const prevTotal = prev ? Object.values(prev.accounts).reduce((s, r) => s + (r.followers || 0), 0) : 0;
  const diff = prev && prevTotal ? total - prevTotal : null;
  const out = [`📊 ملخص اليوم ${snap.date}`, `المتابعون: ${fmt(total)}${diff != null ? ` (${diff >= 0 ? '+' : ''}${fmt(diff)})` : ''}`];
  out.push(fresh.length ? `منشورات جديدة (${fmt(fresh.length)}):` : 'لا منشورات جديدة منذ أمس.');
  for (const { a, p } of fresh.slice(0, 20)) out.push(`• ${PLAT[a.platform]} — ${cut(p.text || 'بدون نص', 80)}\n  ${p.url}`);
  if (fresh.length > 20) out.push(`… و${fmt(fresh.length - 20)} أخرى في اللوحة.`);
  return out.join('\n');
}
