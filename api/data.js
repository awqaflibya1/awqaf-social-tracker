import { ACCOUNTS } from '../lib/accounts.js';
import { loadSnapshots, hasStore } from '../lib/store.js';
import { runCollection } from '../lib/run.js';
import { authorized } from '../lib/auth.js';

export default async function handler(req, res) {
  if (!authorized(req)) return res.status(401).json({ error: 'unauthorized' });
  let snapshots = hasStore() ? await loadSnapshots(120) : [];
  const live = !hasStore() || snapshots.length === 0;
  if (live) snapshots = [...snapshots, await runCollection()];
  res.setHeader('cache-control', 'no-store');
  res.status(200).json({ accounts: ACCOUNTS, snapshots, storage: hasStore(), live });
}
