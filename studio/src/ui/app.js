import { h, render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import htm from 'htm';
import { APP, ORG } from '../shared/brand.js';
import { SIZES } from '../shared/quality.js';
import { defaults, GROUPS, KINDS, problem, toDb } from '../shared/kinds.js';
import { Quality, Outputs } from './outputs.js';
import { paintCard, paintLayers } from './paint.js';

const html = htm.bind(h);
const LOGO = 'assets/emblem.png';
const mmss = s => `${s < 0 ? '-' : ''}${String(Math.floor(Math.abs(s) / 60)).padStart(2, '0')}:${String(Math.abs(s) % 60).padStart(2, '0')}`;
const hms = s => [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
const base = p => p.split(/[\\/]/).pop();
const sound = s => !!KINDS[s.kind].sound;

// ── صور المحرك ومستويات الصوت تصل عشرات المرات في الثانية، فتُرسم مباشرة دون إعادة رسم الواجهة.
const canvases = new Map(), meters = new Map(), health = { loud: Date.now(), bright: Date.now() };
let open = new Set(); // مصادر الصوت غير المكتومة، لكشف الصمت أثناء البث
function picture({ name, w, h: ht, data }) {
  const px = new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength);
  if (name === 'program') { let sum = 0, n = 0; for (let i = 0; i < px.length; i += 1604) { sum += px[i] + px[i + 1] + px[i + 2]; n += 3; } if (sum / n > 6) health.bright = Date.now(); }
  const c = canvases.get(name); if (!c) return;
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  if (c.width !== w) { c.width = w; c.height = ht; } c.getContext('2d').putImageData(new ImageData(px, w, ht), 0, 0);
}
function levels(l) { for (const [id, db] of Object.entries(l)) { if (open.has(id) && db > -50) health.loud = Date.now(); const m = meters.get(id); if (!m) continue; const t = Math.max(0, Math.min(100, (db + 60) / 60 * 100)); m.v = Math.max(t, (m.v || 0) - 7); m.el.style.height = `${100 - m.v}%`; } }
const View = ({ name }) => html`<div class="view"><canvas class="fill" ref=${c => { if (c) canvases.set(name, c); else canvases.delete(name); }} /></div>`;
const Meter = ({ s }) => html`<div class="met" role="img" aria-label=${`مستوى ${s.name}`}><i ref=${el => { if (el) meters.set(s.id, { el }); else meters.delete(s.id); }} /></div>`;

function Dialog({ title, narrow, onClose, children }) {
  useEffect(() => { const k = e => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return html`<div class="dim"><div class=${`dlg ${narrow ? 'nar' : ''}`} role="dialog" aria-label=${title}><header><span>${title}</span><button class="x" aria-label="إغلاق" onClick=${onClose}>×</button></header>${children}</div></div>`;
}
const Switch = ({ on, label, set }) => html`<button class=${`b s ${on ? 'ok' : ''}`} style="width:64px" aria-pressed=${on} aria-label=${label} onClick=${() => set(!on)}>${on ? 'شغال' : 'مطفي'}</button>`;

function Fields({ kind, o, set }) {
  const [devs, setDevs] = useState(null), [ips, setIps] = useState([]), what = kind === 'screen' ? o.what : kind;
  useEffect(() => { if (!KINDS[kind].fields.some(f => f.type === 'device')) return; let on = true; setDevs(null); const load = () => minbar.call('devices', what).then(r => on && setDevs(r.ok || [])); load(); const t = setInterval(load, 4000); return () => { on = false; clearInterval(t); }; }, [what]);
  useEffect(() => { if (kind === 'phone') minbar.call('address').then(r => setIps(r.ok || [])); }, [kind]);
  return KINDS[kind].fields.map(f => {
    const v = o[f.key], put = x => set({ ...o, [f.key]: x });
    if (f.type === 'flag') return html`<div class="f sw" key=${f.key}><span>${f.label}</span><${Switch} on=${v} label=${f.label} set=${put} /></div>`;
    if (f.type === 'file') { const names = (f.many ? v : v ? [v] : []).map(base); return html`<div class="f" key=${f.key}><span>${f.label}</span><div class="file"><button class="b" onClick=${async () => { const r = await minbar.call('pick', f.ext, f.many); if (r.ok?.length) put(f.many ? r.ok : r.ok[0]); }}>اختر من الجهاز</button><span dir="auto">${names.length > 1 ? `${names.length} ملفات` : names[0] || 'لم تختر بعد'}</span></div></div>`; }
    if (f.type === 'device') return html`<label class="f" key=${f.key}><span>${f.label}</span><select class="in" value=${v} onChange=${e => put(e.target.value)}><option value="">${!devs ? 'جارٍ البحث…' : devs.length ? ['mic', 'pc'].includes(kind) ? 'الأساسي في الجهاز' : 'اختر من القائمة' : 'لا يوجد جهاز موصول'}</option>${(devs || []).map(d => html`<option value=${d.value}>${d.name}</option>`)}</select></label>`;
    if (f.type === 'address') return html`<div class="f" key=${f.key}><span>${f.label}</span><b dir="ltr" style="user-select:text;font-size:16px">${ips.map(i => html`<div>srt://${i}:${v}</div>`)}</b></div>`;
    return html`<label class="f" key=${f.key}><span>${f.label}</span>${f.type === 'list' ? html`<select class="in" value=${v} onChange=${e => f.key === 'what' ? set({ ...o, what: e.target.value, device: '' }) : put(e.target.value)}>${f.options.map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>` : html`<input class="in" dir="auto" placeholder=${f.hint} value=${v} onInput=${e => put(e.target.value)} />`}</label>`;
  });
}
function SourceDialog({ st, edit, act, onClose }) {
  const [kind, setKind] = useState(edit?.kind || 'camera'), [o, setO] = useState(edit?.opts || defaults('camera')), [name, setName] = useState(edit?.name || ''), [err, setErr] = useState('');
  const k = KINDS[kind], auto = useMemo(() => { const n = st.sources.filter(s => s.kind === kind).length; return n ? `${k.name} ${n + 1}` : k.name; }, [kind]);
  const save = async () => { const e = problem(kind, o); if (e) return setErr(e); const r = edit ? await act('editSource', edit.id, { name, opts: o }) : await act('addSource', { kind, name: name || auto, opts: o }); if (r) onClose(); };
  const form = html`<div class="form"><h2>${k.name}</h2><p>${k.hint}</p><label class="f"><span>الاسم في البرنامج</span><input class="in" placeholder=${auto} value=${name} onInput=${e => setName(e.target.value)} /></label><${Fields} key=${kind} kind=${kind} o=${o} set=${x => { setO(x); setErr(''); }} /></div>`;
  return html`<${Dialog} title=${edit ? `إعدادات ${edit.name}` : 'إضافة مصدر'} narrow=${!!edit} onClose=${onClose}>
    ${edit ? form : html`<div class="two"><div class="kinds">${GROUPS.map(([g, ks]) => html`<div><small>${g}</small><div>${ks.map(x => html`<button disabled=${KINDS[x].soon} class=${x === kind ? 'on' : ''} aria-pressed=${x === kind} onClick=${() => { setKind(x); setO(defaults(x)); setErr(''); }}>${KINDS[x].name}${KINDS[x].soon ? html`<small style="display:block;font-weight:400">قريباً</small>` : ''}</button>`)}</div></div>`)}</div>${form}</div>`}
    <footer><span class=${err ? 'err' : 'sub'}>${err || (edit ? '' : k.sound ? 'يظهر كقناة جديدة في المازج، مكتوم حتى تفتحه.' : 'يظهر في المعاينة أولاً، ولا يراه المشاهدون حتى تخرجه.')}</span><span class="sp" />
      ${edit && html`<button class="b no" onClick=${async () => (await act('removeSource', edit.id)) && onClose()}>حذف المصدر</button>`}<button class="b" onClick=${onClose}>إلغاء</button><button class="b y" style="height:44px;padding:0 26px" onClick=${save}>${edit ? 'حفظ' : k.sound ? 'أضف إلى المازج' : 'أضف إلى المعاينة'}</button></footer></${Dialog}>`;
}
function RundownDialog({ st, act, onClose }) {
  const vis = st.sources.filter(s => !sound(s)), [r, setR] = useState(st.rundown.map(x => ({ ...x })));
  const put = (i, v) => setR(r.map((x, n) => n === i ? { ...x, ...v } : x)), swap = (i, j) => { const a = [...r]; [a[i], a[j]] = [a[j], a[i]]; setR(a); };
  return html`<${Dialog} title="ترتيب الفقرات" onClose=${onClose}><div class="form">${!r.length && html`<p>أضف الفقرات بالترتيب: انتظار، مقدمة، كلمة، محاضرة، ختام.</p>`}
    ${r.map((x, i) => html`<div style="display:grid;grid-template-columns:24px 1fr 220px 110px auto;gap:8px;align-items:center"><b>${i + 1}</b><input class="in" aria-label="اسم الفقرة" placeholder="اسم الفقرة" value=${x.name} onInput=${e => put(i, { name: e.target.value })} /><select class="in" aria-label="المصدر" value=${x.source} onChange=${e => put(i, { source: e.target.value })}>${vis.map(s => html`<option value=${s.id}>${s.name}</option>`)}</select><input class="in" type="number" min="0" step="0.5" aria-label="المدة بالدقائق" title="المدة بالدقائق" value=${x.seconds / 60} onChange=${e => put(i, { seconds: Math.round(e.target.value * 60) })} /><span style="display:flex;gap:4px"><button class="b s" disabled=${!i} aria-label="فوق" onClick=${() => swap(i, i - 1)}>↑</button><button class="b s" disabled=${i === r.length - 1} aria-label="تحت" onClick=${() => swap(i, i + 1)}>↓</button><button class="b s" onClick=${() => setR(r.filter((_, n) => n !== i))}>حذف</button></span></div>`)}
    <div><button class="b" onClick=${() => setR([...r, { name: '', source: vis[0].id, seconds: 300 }])}>+ فقرة</button></div></div>
    <footer><span class="sub">المدة بالدقائق</span><span class="sp" /><button class="b" onClick=${onClose}>إلغاء</button><button class="b y" onClick=${async () => (await act('setRundown', r)) && onClose()}>حفظ</button></footer></${Dialog}>`;
}
function Settings({ st, sys, act, onClose }) {
  const [code, setCode] = useState(''), busy = !!(sys.live || sys.recording), server = st.route === 'server';
  return html`<${Dialog} title="الإعدادات" onClose=${onClose}><div class="form">
    ${busy && html`<p style="color:#e0b93a">الجودة والطريق لا تتغير أثناء البث أو التسجيل.</p>`}
    <b>طريق البث</b><div class="ways">${[['direct', 'مباشر من البرنامج', 'المفاتيح هنا، ويبث من هذا الجهاز إلى كل منصة.'], ['server', 'عن طريق السيرفر', 'يرسل صورة واحدة إلى جهاز المكتب، وهو يوزعها على المنصات.']].map(([k, t, d]) => html`<button class=${`way ${st.route === k ? 'on' : ''}`} aria-pressed=${st.route === k} disabled=${busy || k === 'server' && !st.hasRelay} onClick=${() => act('setInfo', { route: k })}><b>${t}</b><span>${d}</span></button>`)}</div>
    ${(server || !st.hasRelay) && html`<div class="out"><b>${st.hasRelay ? st.relay.name || 'السيرفر' : 'ربط السيرفر'}</b><input class="in" dir="ltr" type="password" autocomplete="off" aria-label="رمز الربط" placeholder=${st.hasRelay ? `مربوط: ${st.relay.host}` : 'الصق رمز الربط من السيرفر'} value=${code} onInput=${e => setCode(e.target.value)} /><button class="b ok" disabled=${busy || !code.trim()} onClick=${async () => { if (await act('setRelay', code)) setCode(''); }}>اربط</button>${st.hasRelay && html`<${Quality} o=${st.relay} off=${busy} set=${v => act('setInfo', { relay: v })} name="السيرفر" />`}</div>`}
    ${!server && html`<b>المنصات</b><p>رابط الخادم ومفتاح البث تأخذهم من صفحة «بث مباشر» في كل منصة. المفتاح يُحفظ مشفراً على هذا الجهاز ولا يظهر بعد حفظه.</p><${Outputs} list=${st.platforms} off=${busy} set=${(id, v) => act('setPlatform', id, v)} />`}
    <b>التسجيل على هذا الجهاز</b><div class="out"><span>جودة الملف</span><span class="sp" /><${Quality} same o=${st.rec} off=${busy} set=${v => act('setInfo', { rec: { ...st.rec, kbps: undefined, ...v } })} name="التسجيل" /></div></div></${Dialog}>`;
}

function Layers({ st, act }) {
  const L = st.layers, [d, setD] = useState({ name: L.lower.name, role: L.lower.role, text: L.ticker.text });
  const inp = (k, ph) => html`<input class="in s" placeholder=${ph} aria-label=${ph} value=${d[k]} onInput=${e => setD({ ...d, [k]: e.target.value })} />`;
  return html`<div class="pan"><div class="h"><span>الطبقات فوق الصورة</span></div><div class="scroll">
    <div class="lay"><div><b>اسم المتحدث</b><${Switch} on=${L.lower.on} label="اسم المتحدث" set=${on => act('setLayer', 'lower', { on, name: d.name, role: d.role })} /></div><div>${inp('name', 'الاسم')}${inp('role', 'الصفة أو العنوان')}</div></div>
    <div class="lay"><div><b>الشريط السفلي</b><${Switch} on=${L.ticker.on} label="الشريط السفلي" set=${on => act('setLayer', 'ticker', { on, text: d.text })} /></div><div>${inp('text', 'نص الشريط')}</div></div>
    <div class="lay"><div><b>شعار الهيئة</b><${Switch} on=${L.logo.on} label="شعار الهيئة" set=${on => act('setLayer', 'logo', { on })} /></div></div></div></div>`;
}
function Mixer({ st, act }) {
  const chs = st.sources.filter(s => sound(s) || s.opts.audio);
  return html`<div class="pan"><div class="h"><span>مازج الصوت</span></div>${!chs.length ? html`<div class="empty">لا يوجد صوت بعد. أضف ميكروفوناً من «إضافة مصدر».</div>` : html`<div class="mix">${chs.map(s => html`<div class="ch" key=${s.id}><b title=${s.name}>${s.name}</b><div class="fad"><${Meter} s=${s} /><div class="sc"><span>0</span><span>-20</span><span>-40</span><span>-60</span></div><input class="fader" type="range" min="0" max="100" aria-label=${`مستوى ${s.name}`} value=${s.vol} onInput=${e => act('setAudio', s.id, { vol: e.target.value })} /></div><span class="num">${s.vol ? `${toDb(s.vol).toFixed(1)} dB` : '-∞'}</span><button class=${`b s ${s.muted ? 'no' : ''}`} style="width:100%" aria-pressed=${s.muted} onClick=${() => act('setAudio', s.id, { muted: !s.muted })}>${s.muted ? 'مكتوم' : 'كتم'}</button></div>`)}</div>`}</div>`;
}

function StartDialog({ act, onClose }) {
  const [list, setList] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { const load = () => minbar.call('checks').then(r => setList(r.ok || [])); load(); const t = setInterval(load, 1000); return () => clearInterval(t); }, []);
  const bad = !list || list.some(c => c.level === 'bad'), tag = { ok: ['جاهز', 'ok'], warn: ['انتبه', 'y'], bad: ['ناقص', 'no'] };
  return html`<${Dialog} title="الفحص قبل البث" narrow onClose=${onClose}><div class="form">${(list || []).map(c => html`<div style="display:flex;gap:14px;align-items:center;min-height:44px"><span class=${`b s ${tag[c.level][1]}`} style="width:74px;text-align:center;line-height:28px">${tag[c.level][0]}</span><b>${c.name}</b><span class="sp" /><span>${c.note}</span></div>`)}</div>
    <footer><button class="go" style="flex:1;height:52px" disabled=${bad || busy} onClick=${async () => { setBusy(true); if (await act('goLive')) onClose(); else setBusy(false); }}>${busy ? 'جارٍ الاتصال…' : 'ابدأ البث الآن'}</button><button class="b" style="height:52px" onClick=${onClose}>رجوع</button></footer></${Dialog}>`;
}
function App() {
  const [st, setSt] = useState(null), [sys, setSys] = useState(null), [stats, setStats] = useState(null), [graph, setGraph] = useState([]), [dlg, setDlg] = useState(null), [toast, setToast] = useState(''), [events, setEvents] = useState([]), [now, setNow] = useState(Date.now()), [stepAt, setStepAt] = useState(0), [tr, setTr] = useState('fade');
  const say = text => { setToast(text); clearTimeout(say.t); say.t = setTimeout(() => setToast(''), 5000); };
  const act = async (name, ...a) => { const r = await minbar.call(name, ...a); if (r.error) { say(r.error); return null; } if (r.ok?.sources) setSt(r.ok); return r.ok ?? true; };
  useEffect(() => {
    let last = null;
    minbar.on((what, x) => {
      if (what === 'picture') picture(x); else if (what === 'levels') levels(x); else if (what === 'state') setSt(x); else if (what === 'status') setSys(x);
      else if (what === 'note') setEvents(e => [{ ...x, at: new Date(x.at) }, ...e].slice(0, 60));
      else if (what === 'stats') { const t = Date.now(), b = Object.fromEntries(x.targets.map(y => [y.id, y.bytes])); if (last) { const rate = Math.max(0, ...x.targets.map(y => (y.bytes - (last.b[y.id] ?? y.bytes)) * 8 / (t - last.t))); setGraph(g => [...g, rate].slice(-60)); x.rate = Math.round(rate); } last = { t, b }; setStats(x); }
    });
    minbar.call('state').then(r => { setSt(r.ok.project); setSys(r.ok.status); });
    const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t);
  }, []);
  // صور النصوص والعداد والطبقات: تُرسم هنا بخط الهيئة وتُعطى للمحرك.
  const cards = st?.sources.filter(s => s.kind === 'text') || [], timers = st?.sources.filter(s => s.kind === 'timer' && [st.preview, st.program].includes(s.id)) || [];
  const k = st?.uhd ? 2 : 1;
  useEffect(() => { for (const s of cards) paintCard(s.opts, 0, k).then(b => minbar.call('putImage', `card-${s.id}`, b)); }, [k, JSON.stringify(cards.map(s => [s.id, s.opts]))]);
  useEffect(() => { for (const s of timers) paintCard(s.opts, s.id === st.program ? airAt.current[s.id] ??= Date.now() : (delete airAt.current[s.id], 0), k).then(b => minbar.call('putImage', `card-${s.id}`, b)); }, [now, k, st?.preview, st?.program]);
  useEffect(() => { if (st) paintLayers(st.layers, k).then(l => { for (const [k, b] of Object.entries(l)) minbar.call('putImage', `layer-${k}`, b); }); }, [k, st && JSON.stringify([st.layers.lower.name, st.layers.lower.role, st.layers.ticker.text])]);
  const airAt = useRef({});
  useEffect(() => { const k = e => { if (dlg || /INPUT|SELECT|BUTTON/.test(e.target.tagName) || !st) return; const m = /^F(\d+)$/.exec(e.key); if (m) { const s = st.sources.filter(x => !sound(x))[m[1] - 1]; if (s) { e.preventDefault(); act('setPreview', s.id); } } if (e.code === 'Space') { e.preventDefault(); act('take', tr); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [st, dlg, tr]);
  if (!st || !sys) return null;
  open = new Set(st.sources.filter(s => (sound(s) || s.opts.audio) && !s.muted).map(s => s.id));
  const vis = st.sources.filter(s => !sound(s)), get = id => st.sources.find(s => s.id === id), pv = get(st.preview), pg = get(st.program), pro = st.mode === 'pro';
  const viaServer = st.route === 'server', outs = viaServer ? [{ ...st.relay, id: 'relay', name: st.relay.name || 'السيرفر', on: true }] : st.platforms;
  const mics = st.sources.filter(s => s.kind === 'mic'), cur = st.rundown[st.step];
  const quiet = now - Math.max(health.loud, sys.live) > 15000, dark = now - Math.max(health.bright, sys.live) > 8000, off = Object.entries(sys.targets).filter(([, t]) => t.state !== 'live' && t.state !== 'wait');
  const warn = !sys.ready ? ['المحرك لا يعمل', 'انتظر قليلاً، أو أعد تشغيل البرنامج.'] : sys.live && off.length ? [`${off.map(([id]) => outs.find(p => p.id === id)?.name).join('، ')}: البث متوقف`, off[0][1].why || 'يحاول الاتصال من جديد.'] : sys.live && dark ? ['الصورة سوداء', 'المشاهدون لا يرون شيئاً.'] : sys.live && quiet ? ['لا يوجد صوت منذ 15 ثانية', 'تأكد من الميكروفون.'] : !mics.length ? ['لا يوجد ميكروفون', 'لن يسمع المشاهدون المتحدث.'] : mics.every(m => m.muted) ? [`${mics.length > 1 ? 'كل الميكروفونات مكتومة' : `${mics[0].name} مكتوم`}`, 'افتحه قبل البدء.'] : null;
  const next = async () => { if (await act('next', tr)) setStepAt(Date.now()); };
  return html`<div class=${`shell ${pro ? '' : 'simple'}`}>
    <div class="top"><img src=${LOGO} alt="شعار الهيئة" /><div><input class="ttl big" placeholder="عنوان البث" aria-label="عنوان البث" value=${st.title} onChange=${e => act('setInfo', { title: e.target.value })} /><br /><input class="ttl" placeholder="المكان" aria-label="المكان" value=${st.place} onChange=${e => act('setInfo', { place: e.target.value })} /></div>
      <div class="seg">${[['pro', 'احترافي'], ['simple', 'بسيط']].map(([k, t]) => html`<button class=${st.mode === k ? 'on' : ''} aria-pressed=${st.mode === k} onClick=${() => act('setInfo', { mode: k })}>${t}</button>`)}</div><button class="b" style="background:#0f4439;border-color:#3f8473" onClick=${() => setDlg({ t: 'settings' })}>الإعدادات</button><span class="sp" />${stats && html`<span class="stat">المعالج<b class="num">${Math.round(stats.cpu)}%</b></span><span class="stat">الصورة<b class="num">${Math.round(stats.fps)} fps</b></span>`}<span class="stat">${sys.live ? 'مدة البث' : 'الساعة'}<b class="num" style="font-size:20px">${sys.live ? hms((now - sys.live) / 1000) : new Date(now).toLocaleTimeString('en-GB')}</b></span>
      <button class=${`b ${sys.recording ? 'no' : ''}`} style="height:44px" aria-pressed=${sys.recording} disabled=${!sys.ready} onClick=${() => act('record', !sys.recording)}>${sys.recording ? 'يسجل الآن' : 'تسجيل'}</button>${sys.live ? html`<button class="go" style="background:#fff;color:#8f2622" onClick=${() => setDlg({ t: 'end' })}>إنهاء البث</button>` : html`<button class="go" disabled=${!sys.ready} onClick=${() => setDlg({ t: 'start' })}>ابدأ البث</button>`}</div>
    <div class="body">
      ${pro && html`<div class="pan"><div class="h"><span>ترتيب الفقرات</span><button class="b s" onClick=${() => setDlg({ t: 'rundown' })}>تعديل</button></div><div class="scroll">${!st.rundown.length && html`<div class="empty">رتّب فقرات البث هنا، وبعدها تتنقل بينها بضغطة واحدة.</div>`}${st.rundown.map((r, i) => html`<button class=${`row ${i === st.step ? 'now' : i === st.step + 1 ? 'nxt' : ''}`} onClick=${() => act('setPreview', r.source)}><b>${i + 1}</b><span><b>${r.name}</b><small>${i === st.step ? 'الآن' : i === st.step + 1 ? 'التالية' : get(r.source).name}</small></span><span class="num">${mmss(r.seconds)}</span></button>`)}</div>
        ${!!st.rundown.length && html`<div style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">${cur && html`<div style="display:flex;justify-content:space-between"><span>باقي على الفقرة</span><b class="num" style="font-size:18px">${mmss(stepAt ? cur.seconds - Math.floor((now - stepAt) / 1000) : cur.seconds)}</b></div>`}<button class="b y" style="height:46px;font-size:16px" disabled=${st.step >= st.rundown.length - 1} onClick=${next}>${st.step < 0 ? 'ابدأ الفقرات' : 'الفقرة التالية'}</button>${st.step >= 0 && html`<button class="b s" onClick=${() => { setStepAt(0); act('resetRundown'); }}>رجوع للبداية</button>`}</div>`}</div>`}
      <div class="col"><div class="mons"><div class="pan mon"><div class="h"><span>المعاينة</span><span class="sub" style="color:#fff">${pv.name}</span></div><${View} name="preview" /></div>
        <div class="pan trans"><button class="cut" onClick=${() => act('take', 'cut')}>قطع</button>${[['fade', 'تلاشي'], ['slide', 'انزلاق'], ['brand', 'فاصل الهيئة']].map(([k, t]) => html`<button class="b" style=${tr === k ? 'border-color:#e0b93a' : ''} onClick=${() => { setTr(k); act('take', k); }}>${t}</button>`)}<label style="text-align:center;font-size:13px;color:#b0bdb8">زمن الانتقال<select class="in s" style="padding:0 4px" value=${st.speed} onChange=${e => act('setInfo', { speed: e.target.value })}>${[300, 500, 800, 1200, 2000].map(x => html`<option value=${x}>${x / 1000} ثانية</option>`)}</select></label></div>
        <div class=${`pan mon pg ${sys.live ? 'live' : ''}`}><div class="h"><span>${sys.live ? 'على الهواء' : 'الخرج'}</span><span class="sub" style="color:#fff">${pg.name}</span></div><${View} name="program" /></div></div>
        <div class="pan"><div class="h"><span>المصادر</span><span style="display:flex;gap:6px"><button class="b s" onClick=${() => setDlg({ t: 'source', edit: pv })}>إعدادات «${pv.name}»</button><button class="b s y" onClick=${() => setDlg({ t: 'source' })}>+ إضافة مصدر</button></span></div><div class="strip">${vis.map((s, i) => html`<button key=${s.id} class=${`src ${s.id === st.program ? 'pg' : s.id === st.preview ? 'pv' : ''}`} onClick=${() => act('setPreview', s.id)} onDblClick=${() => setDlg({ t: 'source', edit: s })}><${View} name=${s.id} /><span class="n"><em>${s.name}</em><span class="num">${i < 12 ? `F${i + 1}` : ''}</span></span></button>`)}</div></div>
        <div class="low"><${Mixer} st=${st} act=${act} />${pro && html`<${Layers} st=${st} act=${act} />`}</div></div>
      <div class="col"><div class="pan"><div class="h"><span>${viaServer ? 'البث عن طريق' : 'المنصات'}</span></div>${outs.map(p => html`<div class="plat"><span><b>${p.name}</b> <small class="sub">${Object.fromEntries(SIZES)[p.size]}</small></span><span class="sp" />${sys.targets[p.id] && html`<span style=${`margin-left:10px;color:${sys.targets[p.id].state === 'live' ? '#6fd3a6' : '#ffb1ab'}`}>${{ live: 'مباشر', wait: 'يتصل…', retry: 'يعيد الاتصال', off: 'متوقف' }[sys.targets[p.id].state]}</span>`}${!viaServer && html`<${Switch} on=${p.on} label=${p.name} set=${on => act('setPlatform', p.id, { on })} />`}</div>`)}</div>
        ${!!sys.live && html`<div class="pan"><div class="h"><span>سرعة الإرسال</span><span class="num sub">${stats?.rate || 0} kb/s</span></div><svg viewBox="0 0 240 56" preserveAspectRatio="none" style="display:block;width:100%;height:56px;background:#0c110f" role="img" aria-label="رسم سرعة الإرسال"><polyline fill="none" stroke="#4fd09a" stroke-width="2" vector-effect="non-scaling-stroke" points=${graph.map((v, i) => `${i * 240 / 59},${54 - Math.min(1, v / (Math.max(1000, ...graph) * 1.15)) * 52}`).join(' ')} /></svg></div>`}
        <div class="pan" style="flex:1"><div class="h"><span>سجل البث</span><button class="b s" onClick=${() => act('openFolder')}>مجلد التسجيلات</button></div><div class="scroll">${!events.length && html`<div class="empty">هنا يظهر كل ما يحدث أثناء البث.</div>`}${events.map(e => html`<div class=${`ev ${e.bad ? 'bad' : ''}`}><small class="num">${e.at.toLocaleTimeString('en-GB')}</small> ${e.text}</div>`)}</div></div>
        ${warn && html`<div class="warn" role="status"><b>${warn[0]}</b><span>${warn[1]}</span>${!sys.ready || sys.live && (off.length || dark) ? '' : mics.length ? html`<button class="b" style="background:#231a02;color:#fff" onClick=${() => act('setAudio', mics[0].id, { muted: false })}>افتح الصوت</button>` : html`<button class="b" style="background:#231a02;color:#fff" onClick=${() => setDlg({ t: 'source' })}>أضف ميكروفوناً</button>`}</div>`}</div>
    </div>
    ${dlg?.t === 'source' && html`<${SourceDialog} st=${st} edit=${dlg.edit} act=${act} onClose=${() => setDlg(null)} />`}${dlg?.t === 'rundown' && html`<${RundownDialog} st=${st} act=${act} onClose=${() => setDlg(null)} />`}${dlg?.t === 'settings' && html`<${Settings} st=${st} sys=${sys} act=${act} onClose=${() => setDlg(null)} />`}
    ${dlg?.t === 'start' && html`<${StartDialog} act=${act} onClose=${() => setDlg(null)} />`}${dlg?.t === 'end' && html`<${Dialog} title="إنهاء البث" narrow onClose=${() => setDlg(null)}><div class="form"><p style="font-size:16px">سيتوقف البث في كل المنصات، ويُحفظ التسجيل.</p></div><footer><button class="b no" style="height:48px;flex:1" onClick=${async () => { await act('endLive'); setDlg(null); }}>إنهاء البث</button><button class="b" style="height:48px" onClick=${() => setDlg(null)}>رجوع</button></footer></${Dialog}>`}
    ${toast && html`<div class="toast" role="alert">${toast}</div>`}</div>`;
}
document.title = APP;
render(html`<${App} />`, document.getElementById('app'));
