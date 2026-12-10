import { ACCOUNTS } from '@/lib/accounts';
import { loadSnapshots, hasStore } from '@/lib/store';
import { runCollection } from '@/lib/run';
import { authorized } from '@/lib/auth';
import type { DataResponse } from '@/lib/types';

// يرجع الحسابات وكل اللقطات المحفوظة. بدون تخزين: يجمع البيانات مباشرة (الوضع المباشر).
export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  let snapshots = hasStore() ? await loadSnapshots(120) : [];
  const live = !hasStore() || snapshots.length === 0;
  if (live) snapshots = [...snapshots, await runCollection()];
  const body: DataResponse = { accounts: ACCOUNTS, snapshots, storage: hasStore(), live };
  return Response.json(body, { headers: { 'cache-control': 'no-store' } });
}
