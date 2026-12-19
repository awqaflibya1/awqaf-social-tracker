// خدمة بوت تليجرام للهيئة (تشتغل على الخادم الدائم بجانب Telegram Local Bot API Server).
// - تستقبل الفيديوهات (حتى 2 جيجا) من مجموعة البوت، تحفظها، وتضيفها مسودة في جدولة اللوحة،
//   وترد بأزرار لاختيار المنصات و«انشر الآن».
// - تقدّم الملفات للمنصات (فيسبوك، إنستغرام) برابط موقّع مؤقت، وترفعها ليوتيوب وقناة تليجرام كمهام.
// - تمرّر طلبات اللوحة إلى Bot API (اللوحة لا تصل للخادم المحلي مباشرة).
// بدون أي مكتبات خارجية: Node 22 فقط.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const env = process.env;
const need = k => { if (!env[k]) { console.error(`ينقص المتغير ${k} في ملف .env`); process.exit(1); } return env[k]; };
const list = v => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
const TOKEN = need('BOT_TOKEN');
const SECRET = need('BRIDGE_SECRET');
const DASH = need('DASHBOARD_URL').replace(/\/+$/, '');
const API = (env.BOT_API_URL || 'http://telegram-bot-api:8081').replace(/\/+$/, '');
const DATA = env.DATA_DIR || '/var/lib/telegram-bot-api';
const MEDIA = path.join(DATA, 'awqaf-media');
const TMP = path.join(MEDIA, 'tmp');
const GROUPS = list(env.TELEGRAM_GROUP_ID);       // المجموعات المسموح لها باستخدام البوت
const USERS = list(env.ALLOWED_USERS);            // (اختياري) أشخاص يقدرون يرسلوا للبوت في الخاص
const KEEP_DAYS = Number(env.MEDIA_DAYS || 30);   // مدة بقاء الفيديو على الخادم
const PORT = Number(env.PORT || 8080);
const PLATS = [['telegram', 'تليجرام'], ['facebook', 'فيسبوك'], ['youtube', 'يوتيوب'], ['instagram', 'إنستغرام']];

const log = (...a) => console.log(new Date().toISOString(), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length > 0 && x.length === y.length && crypto.timingSafeEqual(x, y); };
const sign = (id, exp) => crypto.createHmac('sha256', SECRET).update(`${id}.${exp}`).digest('base64url');

// طلب HTTP بدون حد زمني (رفع وتنزيل ملفات كبيرة). body: نص أو مسار ملف { file }.
function request(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, { method, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null; try { json = JSON.parse(text); } catch {}
        resolve({ status: res.statusCode, headers: res.headers, json, text });
      });
    });
    req.on('error', reject);
    if (body?.file) fs.createReadStream(body.file).on('error', reject).pipe(req);
    else req.end(body);
  });
}

async function tg(method, params = {}) {
  const r = await request(`${API}/bot${TOKEN}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) });
  return r.json || { ok: false, description: `Bot API ${r.status}` };
}

async function dash(action, body = {}) {
  const r = await fetch(`${DASH}/api/bot`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-bridge-key': SECRET },
    body: JSON.stringify({ action, ...body }), signal: AbortSignal.timeout(310_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `اللوحة ردت بخطأ ${r.status}`);
  return j;
}
const kickRun = () => fetch(`${DASH}/api/schedule/run`).catch(() => {});

// ───────── الملفات ─────────
const metaPath = id => path.join(MEDIA, `${id}.json`);
async function readMeta(id) {
  if (!/^[a-f0-9]{8,32}$/.test(id)) return null;
  try { return JSON.parse(await fsp.readFile(metaPath(id), 'utf8')); } catch { return null; }
}
async function removeMedia(id) {
  const m = await readMeta(id);
  if (m) await fsp.rm(path.join(MEDIA, m.file), { force: true });
  await fsp.rm(metaPath(id), { force: true });
}
async function cleanup() {
  const now = Date.now();
  for (const dir of [MEDIA, TMP]) {
    for (const f of await fsp.readdir(dir).catch(() => [])) {
      const p = path.join(dir, f), st = await fsp.stat(p).catch(() => null);
      if (!st?.isFile()) continue;
      const max = dir === TMP ? 864e5 : KEEP_DAYS * 864e5;
      if (now - st.mtimeMs > max && f !== 'jobs.json') await fsp.rm(p, { force: true });
    }
  }
  for (const [id, j] of jobs) if (now - j.at > 3 * 864e5) jobs.delete(id);
  saveJobs();
}

// ───────── المهام الطويلة (رفع فيديو كبير) ─────────
const JOBS = path.join(MEDIA, 'jobs.json');
const jobs = new Map();
function saveJobs() { fs.writeFile(JOBS, JSON.stringify([...jobs]), () => {}); }
function loadJobs() {
  try {
    for (const [id, j] of JSON.parse(fs.readFileSync(JOBS, 'utf8'))) {
      if (j.state === 'running') Object.assign(j, { state: 'error', error: 'توقف بسبب إعادة تشغيل خادم البوت، أعد المحاولة' });
      jobs.set(id, j);
    }
  } catch {}
}
function startJob(fn) {
  const id = crypto.randomBytes(8).toString('hex');
  const job = { state: 'running', at: Date.now() };
  jobs.set(id, job); saveJobs();
  fn().then(result => Object.assign(job, { state: 'done', result }))
    .catch(e => { Object.assign(job, { state: 'error', error: String(e?.message || e) }); log('job', id, job.error); })
    .finally(() => { saveJobs(); kickRun(); });
  return id;
}

async function download(url) {
  const file = path.join(TMP, crypto.randomBytes(8).toString('hex'));
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error(`تعذّر تنزيل الملف من اللوحة (${r.status})`);
  const { Readable } = await import('node:stream');
  const { pipeline } = await import('node:stream/promises');
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(file));
  return file;
}

// نشر في قنوات تليجرام: بمعرّف الملف في تليجرام (فوري)، أو من الملف المحفوظ، أو بتنزيله من اللوحة.
// بعد أول إرسال نأخذ معرّف الملف من الرد، فبقية القنوات لا تحتاج رفعاً من جديد.
async function jobTelegram(b) {
  const text = String(b.text || '').trim();
  const field = b.kind === 'video' ? 'video' : 'photo';
  const chats = Array.isArray(b.chats) && b.chats.length ? b.chats : [b.chat];
  let tmp = null, fileId = b.fileId;
  const send = (chat, s) => tg(b.kind === 'video' ? 'sendVideo' : 'sendPhoto', {
    chat_id: chat, [field]: s, ...(b.kind === 'video' ? { supports_streaming: true } : {}),
    ...(text && text.length <= 1024 ? { caption: text } : {}),
  });
  const localFile = async () => {
    if (b.bridgeId) { const m = await readMeta(b.bridgeId); if (!m) throw new Error('الملف لم يعد موجوداً على خادم البوت'); return path.join(MEDIA, m.file); }
    if (b.url) return (tmp ||= await download(b.url));
    throw new Error('لا يوجد ملف');
  };
  const pages = {};
  try {
    for (const chat of chats) {
      try {
        let res = fileId ? await send(chat, fileId) : null;
        if (!res?.ok) res = await send(chat, `file://${await localFile()}`);
        if (!res.ok) throw new Error(res.description || 'خطأ من تليجرام');
        const r = res.result;
        fileId ||= r?.video?.file_id || (Array.isArray(r?.photo) ? r.photo[r.photo.length - 1]?.file_id : undefined);
        if (text.length > 1024) await tg('sendMessage', { chat_id: chat, text });
        pages[chat] = { ok: true, url: r.chat?.username ? `https://t.me/${r.chat.username}/${r.message_id}` : undefined };
      } catch (e) { pages[chat] = { ok: false, error: String(e.message || e) }; }
    }
  } finally { if (tmp) fsp.rm(tmp, { force: true }); }
  return { url: Object.values(pages).map(p => p.url).find(Boolean), pages };
}

// رفع ليوتيوب: اللوحة فتحت جلسة الرفع، والخادم يرسل الملف إليها.
async function jobYoutube(b) {
  const m = await readMeta(b.bridgeId);
  if (!m) throw new Error('الملف لم يعد موجوداً على خادم البوت');
  const file = path.join(MEDIA, m.file), st = await fsp.stat(file);
  const r = await request(b.uploadUrl, { method: 'PUT', headers: { 'content-type': b.contentType || m.contentType, 'content-length': st.size }, body: { file } });
  if (r.status >= 300 || !r.json?.id) throw new Error(r.json?.error?.message || `فشل الرفع على يوتيوب (${r.status})`);
  return { id: r.json.id, url: `https://youtu.be/${r.json.id}` };
}

// ───────── البوت ─────────
const allowed = msg => GROUPS.includes(String(msg.chat.id)) || (msg.chat.type === 'private' && USERS.includes(String(msg.from?.id)));
const who = u => [u?.first_name, u?.last_name].filter(Boolean).join(' ') || (u?.username ? `@${u.username}` : '');

function keyboard(id, mask, ready = {}) {
  const rows = [];
  for (let i = 0; i < PLATS.length; i += 2) rows.push(PLATS.slice(i, i + 2).map(([k, label], j) => {
    const bit = 1 << (i + j), on = mask & bit;
    return { text: `${on ? '✅' : '▫️'} ${label}${ready[k] === false ? ' (غير مربوط)' : ''}`, callback_data: `t:${id}:${mask ^ bit}` };
  }));
  rows.push([{ text: '🚀 انشر الآن', callback_data: `go:${id}:${mask}` }, { text: '🗑 إلغاء', callback_data: `x:${id}` }]);
  rows.push([{ text: '📋 أكمل من اللوحة (عنوان، نص، موعد)', url: DASH }]);
  return { inline_keyboard: rows };
}
const readyCache = new Map(); // postId → جاهزية المنصات (لعرض «غير مربوط» على الأزرار)

async function onVideo(msg) {
  const f = msg.video || msg.document;
  const status = await tg('sendMessage', { chat_id: msg.chat.id, reply_parameters: { message_id: msg.message_id }, text: '⏳ وصل الفيديو، جارٍ تجهيزه…' });
  const sid = status.result?.message_id;
  const edit = (text, reply_markup) => tg('editMessageText', { chat_id: msg.chat.id, message_id: sid, text, ...(reply_markup ? { reply_markup } : {}) });
  try {
    if (f.file_size > 2000 * 1048576) throw new Error('الملف أكبر من 2 جيجا، وهذا أقصى حد لتليجرام');
    const gf = await tg('getFile', { file_id: f.file_id });
    if (!gf.ok) throw new Error(gf.description || 'تعذّر تنزيل الملف');
    const id = crypto.randomBytes(8).toString('hex');
    const name = (f.file_name || `video-${msg.message_id}.mp4`).replace(/[\\/]/g, '_');
    const ext = (path.extname(name).slice(1) || (f.mime_type === 'video/quicktime' ? 'mov' : 'mp4')).toLowerCase().replace(/[^a-z0-9]/g, '');
    const file = `${id}.${ext}`, dest = path.join(MEDIA, file);
    // الخادم المحلي يرجع مساراً كاملاً للملف. نفس القرص، فالنقل فوري.
    await fsp.rename(gf.result.file_path, dest).catch(() => fsp.copyFile(gf.result.file_path, dest));
    const size = (await fsp.stat(dest)).size;
    const contentType = f.mime_type || (ext === 'mov' ? 'video/quicktime' : 'video/mp4');
    await fsp.writeFile(metaPath(id), JSON.stringify({ file, name, size, contentType, at: Date.now() }));
    const d = await dash('ingest', { bridgeId: id, name, size, contentType, fileId: f.file_id, caption: msg.caption || '', from: who(msg.from) });
    readyCache.set(d.id, d.ready);
    await edit(`🎬 ${d.title}\n${(size / 1048576).toFixed(1)} ميغابايت — أُضيف مسودة في الجدولة.\nاختر المنصات ثم «انشر الآن»، أو أكمل من اللوحة.`, keyboard(d.id, 0, d.ready));
  } catch (e) {
    log('video', e);
    await edit(`❌ تعذّر تجهيز الفيديو: ${e.message}`);
  }
}

async function onCallback(q) {
  const msg = q.message, [kind, id, m] = String(q.data || '').split(':');
  const answer = (text, alert = false) => tg('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: alert });
  if (!msg || !allowed({ chat: msg.chat, from: q.from })) return answer('غير مسموح', true);
  const mask = Number(m) || 0;
  const platforms = PLATS.filter((_, i) => mask & (1 << i)).map(([k]) => k);
  try {
    if (kind === 't') {
      await tg('editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: keyboard(id, mask, readyCache.get(id)) });
      return answer('');
    }
    if (kind === 'go') {
      if (!platforms.length) return answer('اختر منصة واحدة على الأقل', true);
      await answer('جارٍ النشر…');
      await tg('editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: [] } });
      try {
        const r = await dash('publish', { id, platforms, by: who(q.from) });
        await tg('sendMessage', { chat_id: msg.chat.id, reply_parameters: { message_id: msg.message_id }, text: `${r.text}\n(بطلب ${who(q.from)})`, link_preview_options: { is_disabled: true } });
      } catch (e) {
        await tg('editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: keyboard(id, mask, readyCache.get(id)) });
        await tg('sendMessage', { chat_id: msg.chat.id, reply_parameters: { message_id: msg.message_id }, text: `❌ ${e.message}` });
      }
      return;
    }
    if (kind === 'x') {
      await dash('discard', { id });
      await tg('editMessageText', { chat_id: msg.chat.id, message_id: msg.message_id, text: `🗑 أُلغي (بطلب ${who(q.from)}).` });
      return answer('أُلغي');
    }
  } catch (e) { return answer(e.message.slice(0, 190), true); }
}

const HELP = [
  'بوت النشر للهيئة العامة للأوقاف والشؤون الإسلامية.',
  '• أرسل أي فيديو هنا (حتى 2 جيجا): يُضاف مسودة في جدولة اللوحة، وتختار المنصات من الأزرار.',
  '  السطر الأول من وصف الفيديو يصير عنوانه، والوصف كله نص المنشور.',
  '• /queue — المنشورات المجدولة والمسودات',
  '• /latest — آخر منشورات حسابات الهيئة',
  '• /id — رقم هذه المحادثة (لضبط الإعدادات)',
].join('\n');

async function onMessage(msg) {
  const text = String(msg.text || '');
  const cmd = text.startsWith('/') ? text.split(/\s/)[0].split('@')[0].toLowerCase() : null;
  const reply = t => tg('sendMessage', { chat_id: msg.chat.id, reply_parameters: { message_id: msg.message_id }, text: t, link_preview_options: { is_disabled: true } });
  if (cmd === '/id') return reply(`رقم المحادثة: ${msg.chat.id}\nرقمك: ${msg.from?.id}`);
  if (!allowed(msg)) { if (cmd === '/start' && msg.chat.type === 'private') return reply('هذا البوت خاص بفريق الإعلام في الهيئة.'); return; }
  if (cmd === '/start' || cmd === '/help') return reply(HELP);
  if (cmd === '/queue') return reply((await dash('queue').catch(e => ({ text: `❌ ${e.message}` }))).text);
  if (cmd === '/latest') return reply((await dash('latest').catch(e => ({ text: `❌ ${e.message}` }))).text);
  if (msg.video || (msg.document && /^video\//.test(msg.document.mime_type || ''))) return onVideo(msg);
}

async function poll() {
  let offset = 0;
  for (;;) {
    try {
      const r = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query', 'my_chat_member'] });
      if (!r.ok) { log('getUpdates', r.description); await sleep(5000); continue; }
      for (const u of r.result) {
        offset = u.update_id + 1;
        // كل تحديث يعالج لوحده حتى لا يوقف فيديو كبير بقية الرسائل.
        (u.message ? onMessage(u.message) : u.callback_query ? onCallback(u.callback_query)
          : u.my_chat_member ? dash('channel', { chat: u.my_chat_member.chat, member: u.my_chat_member.new_chat_member }) // قناة أُضيف فيها البوت أو أُزيل
          : Promise.resolve()).catch(e => log('update', e));
      }
    } catch (e) { log('poll', e.message); await sleep(5000); }
  }
}

// ───────── خادم HTTP (خلف Caddy بـ HTTPS) ─────────
async function body(req) { const c = []; for await (const x of req) c.push(x); try { return JSON.parse(Buffer.concat(c).toString('utf8') || '{}'); } catch { return {}; } }
const send = (res, status, j) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(j)); };
const CALLS = new Set(['getMe', 'getChat', 'getChatMember', 'sendMessage', 'editMessageText', 'deleteMessage']);

async function serveMedia(req, res, id, q) {
  const exp = Number(q.get('exp')), sig = q.get('sig');
  if (!exp || exp < Date.now() || !same(sig, sign(id, exp))) return send(res, 403, { error: 'forbidden' });
  const m = await readMeta(id);
  if (!m) return send(res, 404, { error: 'not found' });
  const file = path.join(MEDIA, m.file), size = (await fsp.stat(file)).size;
  const h = { 'content-type': m.contentType, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    const start = range[1] ? Number(range[1]) : size - Number(range[2]);
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start < 0) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { ...h, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    return req.method === 'HEAD' ? res.end() : fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...h, 'content-length': size });
  return req.method === 'HEAD' ? res.end() : fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x'), p = u.pathname.split('/').filter(Boolean);
    if (p[0] === 'health') return send(res, 200, { ok: true });
    if (p[0] === 'media' && p[1] && (req.method === 'GET' || req.method === 'HEAD')) return serveMedia(req, res, p[1], u.searchParams);
    if (!same(req.headers['x-bridge-key'], SECRET)) { await sleep(800); return send(res, 401, { error: 'unauthorized' }); }
    if (p[0] === 'media' && p[1] && req.method === 'DELETE') { await removeMedia(p[1]); return send(res, 200, { ok: true }); }
    if (p[0] === 'call' && req.method === 'POST') {
      const b = await body(req);
      if (!CALLS.has(b.method)) return send(res, 400, { error: 'دالة غير مسموحة' });
      return send(res, 200, await tg(b.method, b.params || {}));
    }
    if (p[0] === 'jobs' && req.method === 'POST') {
      const b = await body(req);
      if (b.type === 'telegram') return send(res, 200, { id: startJob(() => jobTelegram(b)) });
      if (b.type === 'youtube' && /^https:\/\/[a-z0-9.-]*googleapis\.com\//.test(b.uploadUrl || '')) return send(res, 200, { id: startJob(() => jobYoutube(b)) });
      return send(res, 400, { error: 'مهمة غير معروفة' });
    }
    if (p[0] === 'jobs' && p[1]) {
      const j = jobs.get(p[1]);
      return j ? send(res, 200, j) : send(res, 404, { state: 'error', error: 'المهمة غير موجودة على خادم البوت' });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) { log('http', e); if (!res.headersSent) send(res, 500, { error: String(e.message || e) }); }
});

// ───────── التشغيل ─────────
await fsp.mkdir(TMP, { recursive: true });
loadJobs();
// البوت لازم يخرج من خادم تليجرام العام مرة واحدة قبل استخدامه على الخادم المحلي.
const flag = path.join(DATA, '.awqaf-logged-out');
if (!fs.existsSync(flag)) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/logOut`).then(x => x.json()).catch(e => ({ ok: false, description: e.message }));
  log('logOut من الخادم العام:', r.ok ? 'تم' : r.description);
  if (r.ok || /logged out|unauthorized/i.test(r.description || '')) fs.writeFileSync(flag, new Date().toISOString());
}
for (let i = 0; ; i++) {
  const me = await tg('getMe').catch(e => ({ ok: false, description: e.message }));
  if (me.ok) { log(`البوت @${me.result.username} يعمل. المجموعات: ${GROUPS.join(', ') || '(لم تُضبط، أرسل /id في المجموعة)'}`); break; }
  log('بانتظار Bot API المحلي…', me.description); await sleep(Math.min(30_000, 2000 * (i + 1)));
}
await tg('setMyCommands', { commands: [
  { command: 'queue', description: 'المنشورات المجدولة والمسودات' },
  { command: 'latest', description: 'آخر منشورات حسابات الهيئة' },
  { command: 'id', description: 'رقم هذه المحادثة' },
  { command: 'help', description: 'طريقة الاستخدام' },
] });
server.listen(PORT, () => log(`خادم الربط على المنفذ ${PORT}`));
setInterval(() => cleanup().catch(e => log('cleanup', e)), 6 * 3600_000);
poll();
