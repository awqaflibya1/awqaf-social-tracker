export function authorized(req) {
  const key = process.env.ACCESS_KEY;
  const auth = req.headers['authorization'] || '';
  if (process.env.CRON_SECRET && auth === `Bearer ${process.env.CRON_SECRET}`) return true;
  const q = new URL(req.url, 'http://x').searchParams.get('key');
  return !!key && (req.headers['x-access-key'] === key || auth === `Bearer ${key}` || q === key);
}
