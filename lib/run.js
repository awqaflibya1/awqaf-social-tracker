import { ACCOUNTS } from './accounts.js';
import { collectTelegram, collectYouTube, collectFacebook } from './collectors.js';

export async function runCollection() {
  const now = new Date();
  const date = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
  const results = {};
  await Promise.all(ACCOUNTS.filter(a => a.collect).map(async a => {
    try {
      if (a.collect === 'telegram') results[a.id] = await collectTelegram(a.handle);
      else if (a.collect === 'youtube') results[a.id] = await collectYouTube(a.channelId);
      else if (a.collect === 'facebook') results[a.id] = await collectFacebook();
    } catch (e) {
      results[a.id] = { error: String(e.message || e) };
    }
  }));
  return { date, collectedAt: now.toISOString(), accounts: results };
}
