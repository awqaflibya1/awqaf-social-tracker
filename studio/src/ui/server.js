import { h, render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import htm from 'htm';
import { APP } from '../shared/brand.js';
import { SIZES } from '../shared/quality.js';
import { Outputs, Quality } from './outputs.js';
import { paintCard } from './paint.js';
const html = htm.bind(h), canvases = new Map(), SIZE = Object.fromEntries(SIZES);
const hms = s => [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
function picture({ name, w, h: ht, data }) { const c = canvases.get(name); if (!c) return; const px = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength); for (let i = 3; i < px.length; i += 4) px[i] = 255; if (c.width !== w) { c.width = w; c.height = ht; } c.getContext('2d').putImageData(new ImageData(px, w, ht), 0, 0); }

function Channel({ c, act, now }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(null), [copied, setCopied] = useState(false), busy = !!(c.live || c.recording), on = c.platforms.filter(p => p.on);
  useEffect(() => { paintCard({ text: 'نعود بعد قليل', style: 'title' }, 0, c.uhd ? 2 : 1).then(b => minbar.call('putImage', c.id, 'card-wait', b)); }, [c.uhd]);
  const copy = async () => { if (await act('copyCode', c.id)) { setCopied(true); setTimeout(() => setCopied(false), 2500); } };
  const state = !c.ready ? ['المحرك يبدأ…', ''] : c.live ? c.w ? ['مباشر', 'live'] : [`انقطع الموقع، ينتهي بعد ${Math.max(0, c.hold - c.down)} ث`, 'bad'] : c.w ? ['البث وصل', 'ok'] : ['ينتظر البث من الموقع', ''];
  return html`<section class="chn"><div><div class="view"><canvas class="fill" ref=${x => { if (x) canvases.set(c.id, x); else canvases.delete(c.id); }} /></div><p class="num" style="margin:6px 0 0;color:#b0bdb8">${c.w ? `${c.w}×${c.h}` : `UDP ${c.port}`}${c.stats ? `  ${Math.round(c.stats.fps)} fps` : ''}</p></div>
    <div style="display:flex;flex-direction:column;gap:10px;min-width:0"><div class="bar"><input class="in s" style="flex:1;width:auto;font-weight:700" aria-label="اسم القناة" value=${name ?? c.name} onInput=${e => setName(e.target.value)} onChange=${e => act('setChannel', c.id, { name: e.target.value }).then(() => setName(null))} /><span class=${`chip ${state[1]}`}>${state[0]}</span>${!!c.live && html`<b class="num">${hms((now - c.live) / 1000)}</b>`}</div>
      <div class="bar">${on.length ? on.map(p => { const t = c.targets[p.id]?.state; return html`<span class=${`chip ${t === 'live' ? 'live' : t === 'off' || t === 'retry' ? 'bad' : ''}`}>${p.name} ${SIZE[p.size]}${t === 'retry' ? '، يعيد الاتصال' : t === 'off' ? '، متوقف' : ''}</span>`; }) : html`<span style="color:#b0bdb8">لم تشغّل أي منصة في هذه القناة.</span>`}${c.recording && html`<span class="chip live">يسجل</span>`}</div>
      <div class="bar">${c.live ? html`<button class="b no" onClick=${() => act('endLive', c.id)}>إنهاء البث</button>` : html`<button class="b y" disabled=${!c.w || !on.length} onClick=${() => act('goLive', c.id)}>ابدأ البث</button>`}<button class="b" onClick=${copy}>${copied ? 'نُسخ الرمز' : 'نسخ رمز الربط'}</button><button class="b" aria-expanded=${open} onClick=${() => setOpen(!open)}>${open ? 'إخفاء الإعدادات' : 'المنصات والجودة'}</button></div></div>
    ${open && html`<div style="grid-column:1/-1;display:flex;flex-direction:column;gap:12px;border-top:1px solid #2c3733;padding-top:12px"><${Outputs} toggle list=${c.platforms} off=${busy} set=${(p, v) => act('setPlatform', c.id, p, v)} /><div class="out"><b>التسجيل</b><button class=${`b ${c.record ? 'ok' : ''}`} style="width:64px" aria-pressed=${c.record} onClick=${() => act('setChannel', c.id, { record: !c.record })}>${c.record ? 'شغال' : 'مطفي'}</button><span class="sp" /><${Quality} same o=${c.rec} off=${busy} name="التسجيل" set=${v => act('setRec', c.id, { ...c.rec, kbps: undefined, ...v })} /></div>
      <label class="bar"><input type="checkbox" checked=${c.auto} onChange=${e => act('setChannel', c.id, { auto: e.target.checked })} /><span>يبدأ البث على المنصات وحده أول ما يصل من الموقع</span></label><div><button class="b s" disabled=${busy} onClick=${() => act('removeChannel', c.id)}>حذف القناة</button></div></div>`}</section>`;
}
function App() {
  const [hub, setHub] = useState(null), [notes, setNotes] = useState([]), [toast, setToast] = useState(''), [now, setNow] = useState(Date.now()), [host, setHost] = useState(null);
  const act = async (n, ...a) => { const r = await minbar.call(n, ...a); if (r.error) { setToast(r.error); setTimeout(() => setToast(''), 5000); return null; } return r.ok ?? true; };
  useEffect(() => { minbar.on((what, x) => { if (what === 'hub') setHub(x); else if (what === 'picture') picture(x); else if (what === 'note') setNotes(n => [{ ...x, at: new Date(x.at) }, ...n].slice(0, 80)); }); minbar.call('hub').then(r => setHub(r.ok)); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!hub) return null;
  return html`<div class="shell"><div class="top"><img src="assets/emblem.png" alt="شعار الهيئة" /><b style="font-size:18px">سيرفر البث</b><label class="bar" style="display:flex;gap:8px;align-items:center"><span>عنوان السيرفر من خارج المكتب</span><input class="in s" dir="ltr" style="width:230px" placeholder=${`داخل المكتب: ${hub.lan}`} value=${host ?? hub.host} onInput=${e => setHost(e.target.value)} onChange=${e => act('setHost', e.target.value).then(() => setHost(null))} /></label><span class="sp" /><button class="b" onClick=${() => act('openFolder')}>مجلد التسجيلات</button><button class="b y" onClick=${() => act('addChannel', `القناة ${hub.channels.length + 1}`)}>+ قناة</button></div>
    <div class="body" style="grid-template-columns:minmax(0,1fr) 268px"><div class="pan"><div class="hub">${hub.channels.map(c => html`<${Channel} key=${c.id} c=${c} act=${act} now=${now} />`)}</div></div><div class="pan"><div class="h"><span>السجل</span></div><div class="scroll">${!notes.length && html`<div class="empty">هنا يظهر كل ما يحدث في القنوات.</div>`}${notes.map(e => html`<div class=${`ev ${e.bad ? 'bad' : ''}`}><small class="num">${e.at.toLocaleTimeString('en-GB')}</small> ${e.text}</div>`)}</div></div></div>${toast && html`<div class="toast" role="alert">${toast}</div>`}</div>`;
}
document.title = `${APP}: السيرفر`;
render(html`<${App} />`, document.getElementById('app'));
