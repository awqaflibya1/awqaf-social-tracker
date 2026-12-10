import type { DataResponse, Post } from './types';
import { avgOf, DAY, libyaHour, reachOf } from './format';

// كل المؤشرات تُحسب هنا في المتصفح من اللقطات اليومية.
export function series(data: DataResponse, id: string) {
  return data.snapshots.map(s => ({ date: s.date, d: s.accounts[id] })).filter(x => x.d && !x.d.error && !x.d.skipped);
}

// كل منشورات الحساب عبر كل اللقطات، بدون تكرار (آخر قراءة لكل منشور هي المعتمدة).
export function mergedPosts(data: DataResponse, id: string): Post[] {
  const m = new Map<string, Post>();
  for (const s of series(data, id)) for (const p of s.d.posts || []) m.set(p.id, p);
  return [...m.values()].filter(p => p.date);
}

export interface Stats {
  posts: Post[]; withReach: Post[]; followers: number | null; recent: Post[];
  byType: Record<string, number[]>; byHour: Record<number, number[]>;
  avg: number | null; bestType?: [string, number]; bestHour?: [string, number];
}

export function stats(data: DataResponse, id: string): Stats {
  const posts = mergedPosts(data, id);
  // لا نخلط المشاهدات بالتفاعل: إن وُجدت مشاهدات نعتمدها وحدها (ألبومات إنستغرام مثلاً بلا مشاهدات).
  const anyViews = posts.some(p => p.views != null);
  const withReach = posts.filter(p => anyViews ? p.views != null : reachOf(p) != null);
  const followers = series(data, id).at(-1)?.d.followers ?? null;
  const recent = withReach.filter(p => Date.now() - +new Date(p.date!) <= 7 * DAY);
  const byType: Record<string, number[]> = {}, byHour: Record<number, number[]> = {};
  for (const p of withReach) {
    (byType[p.type] ??= []).push(reachOf(p)!);
    (byHour[libyaHour(p.date!)] ??= []).push(reachOf(p)!);
  }
  // الأفضل = أعلى متوسط، بشرط منشورين على الأقل.
  const best = (o: Record<string, number[]>) =>
    Object.entries(o).filter(([, v]) => v.length >= 2).map(([k, v]) => [k, avgOf(v)!] as [string, number]).sort((a, b) => b[1] - a[1])[0];
  return { posts, withReach, followers, recent, byType, byHour, avg: avgOf(withReach.map(p => reachOf(p)!)), bestType: best(byType), bestHour: best(byHour) };
}
