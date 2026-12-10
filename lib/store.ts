import { put, list, get } from '@vercel/blob';
import type { Snapshot } from './types';
export const hasStore = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export async function saveSnapshot(snap: Snapshot) {
  await put(`snapshots/${snap.date}.json`, JSON.stringify(snap), { access: 'private', contentType: 'application/json', allowOverwrite: true, addRandomSuffix: false });
}

async function readJson(pathname: string): Promise<Snapshot | null> {
  const r = await get(pathname, { access: 'private', useCache: false });
  if (!r || !r.stream) return null;
  return JSON.parse(await new Response(r.stream).text());
}

export async function loadSnapshots(days = 120): Promise<Snapshot[]> {
  const blobs: { pathname: string }[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix: 'snapshots/', cursor, limit: 1000 });
    blobs.push(...r.blobs); cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  blobs.sort((a, b) => a.pathname.localeCompare(b.pathname));
  const pick = blobs.slice(-days);
  return (await Promise.all(pick.map(b => readJson(b.pathname)))).filter((x): x is Snapshot => !!x);
}
