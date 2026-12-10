import { runCollection } from '../lib/run.js';
import { saveSnapshot, hasStore } from '../lib/store.js';
import { authorized } from '../lib/auth.js';

export default async function handler(req, res) {
  if (!authorized(req)) return res.status(401).json({ error: 'unauthorized' });
  const snap = await runCollection();
  const saved = hasStore() ? (await saveSnapshot(snap), true) : false;
  res.status(200).json({ ok: true, saved, date: snap.date, summary: Object.fromEntries(Object.entries(snap.accounts).map(([k, v]) => [k, v.error || v.skipped || { followers: v.followers, posts: v.posts?.length }])) });
}
