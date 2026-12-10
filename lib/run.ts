import { ACCOUNTS } from './accounts';
import { collectTelegram, collectYouTube, collectFacebook, collectInstagram } from './collectors';
import type { AccountResult, Snapshot } from './types';

export async function runCollection(): Promise<Snapshot> {
  const now = new Date();
  const date = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
  const results: Record<string, AccountResult> = {};
  await Promise.all(ACCOUNTS.filter(a => a.collect).map(async a => {
    try {
      if (a.collect === 'telegram') results[a.id] = await collectTelegram(a.handle);
      else if (a.collect === 'youtube') results[a.id] = await collectYouTube(a.channelId!);
      else if (a.collect === 'facebook') results[a.id] = await collectFacebook();
      else if (a.collect === 'instagram') results[a.id] = await collectInstagram();
    } catch (e) {
      results[a.id] = { error: String((e as Error)?.message || e) };
    }
  }));
  return { date, collectedAt: now.toISOString(), accounts: results };
}
