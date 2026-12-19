// يرسم نصوص البث صوراً بخط الهيئة وألوانها، فتظهر العربية صحيحة على أي جهاز بلا خطوط مثبتة.
import { ORG } from '../shared/brand.js';
const GREEN = '#14574a', FONT = '"IBM Plex Sans Arabic"';
let ready; const load = () => ready ||= Promise.all([...[400, 600, 700].map(w => document.fonts.load(`${w} 40px ${FONT}`, 'أب')), new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'assets/emblem.png'; })]).then(x => x.at(-1));
// الرسم دائماً بمقاس 1080، وk يضاعف الدقة في 4K.
const board = (w, h, k = 1) => { const c = new OffscreenCanvas(w * k, h * k), g = c.getContext('2d'); g.scale(k, k); g.direction = 'rtl'; g.textBaseline = 'middle'; return [c, g]; };
const bytes = async c => new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
function wrap(g, text, max) { const out = []; for (const para of text.split('\n')) { let line = ''; for (const w of para.split(/\s+/)) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; } out.push(line); } return out; }
// يصغّر الخط حتى يدخل النص في المساحة.
function block(g, text, weight, size, max, height) { for (;; size -= 4) { g.font = `${weight} ${size}px ${FONT}`; const l = wrap(g, text, max); if (l.length * size * 1.45 <= height && l.every(x => g.measureText(x).width <= max) || size <= 28) return { lines: l, size }; } }

export async function paintCard(o, airAt = 0, k = 1) {
  const logo = await load(), [c, g] = board(1920, 1080, k); g.fillStyle = GREEN; g.fillRect(0, 0, 1920, 1080); g.fillStyle = '#fff'; g.textAlign = 'center';
  const timer = o.mode !== undefined, quote = o.style === 'quote', lh = quote ? 190 : 300, lw = lh * logo.width / logo.height; g.drawImage(logo, 960 - lw / 2, quote ? 80 : 130, lw, lh);
  if (timer) {
    const left = Math.max(0, Math.round(Number(o.minutes) * 60 - (airAt ? (Date.now() - airAt) / 1000 : 0))), d = new Date(), z = n => String(n).padStart(2, '0');
    g.font = `600 64px ${FONT}`; g.fillText(o.mode === 'down' ? o.title || '' : 'الساعة الآن', 960, 530);
    g.font = `700 250px ${FONT}`; g.direction = 'ltr'; g.fillText(o.mode === 'down' ? `${z(Math.floor(left / 60))}:${z(left % 60)}` : `${z(d.getHours())}:${z(d.getMinutes())}`, 960, 720);
  } else { const b = block(g, o.text, 700, quote ? 76 : 120, 1560, quote ? 560 : 300), y = (quote ? 620 : 620) - (b.lines.length - 1) * b.size * .725; b.lines.forEach((l, i) => g.fillText(l, 960, y + i * b.size * 1.45)); }
  g.direction = 'rtl'; g.fillStyle = '#d8e8e2'; g.font = `400 50px ${FONT}`; g.fillText(ORG, 960, 965); return bytes(c);
}
export async function paintLayers(L, k = 1) {
  const logo = await load(), out = {}, r = logo.width / logo.height;
  { const [c, g] = board(1920, 1080, k); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 14 * k; g.drawImage(logo, 76, 60, 180 * r, 180); out.logo = await bytes(c); }
  { const [c, g] = board(1920, 1080, k), { name, role } = L.lower; g.font = `700 64px ${FONT}`; const a = g.measureText(name).width; g.font = `400 42px ${FONT}`; const w = Math.min(1300, Math.max(a, g.measureText(role).width, 160) + 90), x = 1840, y = 790, ht = 170, gw = 150 * r + 50;
    g.fillStyle = GREEN; g.fillRect(x - gw, y, gw, ht); g.drawImage(logo, x - gw + 25, y + 10, 150 * r, 150); g.fillStyle = '#fff'; g.fillRect(x - gw - w, y, w, ht); g.textAlign = 'right'; g.fillStyle = '#17201d';
    g.font = `700 64px ${FONT}`; g.fillText(name, x - gw - 45, y + (role ? 60 : ht / 2), w - 90); if (role) { g.fillStyle = '#4c5853'; g.font = `400 42px ${FONT}`; g.fillText(role, x - gw - 45, y + 126, w - 90); } out.lower = await bytes(c); }
  { const font = `600 38px ${FONT}`, [, m] = board(10, 10); m.font = font; const one = Math.ceil(m.measureText(L.ticker.text).width) + 260, n = Math.max(1, Math.ceil(1920 / one)), W = Math.min(16000 / k, Math.max(1920, one * n)), [c, g] = board(W, 68, k);
    g.fillStyle = GREEN; g.fillRect(0, 0, W, 68); g.fillStyle = '#fff'; g.font = font; g.textAlign = 'right'; for (let i = 0; i < n; i++) g.fillText(L.ticker.text, W - i * W / n - 60, 36); out.ticker = await bytes(c); }
  return out;
}
