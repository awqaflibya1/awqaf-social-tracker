import { h, render } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import htm from 'htm';
import { defaults, GROUPS, KINDS, problem, toDb } from '../shared/kinds.js';

const html = htm.bind(h);
const LOGO = 'assets/emblem.png', ORG = 'الهيئة العامة للأوقاف والشؤون الإسلامية';
const media = p => `media://f/${btoa(String.fromCharCode(...new TextEncoder().encode(p))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
const mmss = s => `${s < 0 ? '-' : ''}${String(Math.floor(Math.abs(s) / 60)).padStart(2, '0')}:${String(Math.abs(s) % 60).padStart(2, '0')}`;
const hms = s => [s / 3600, s / 60 % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, '0')).join(':');
const base = p => p.split(/[\\/]/).pop();
const sound = s => !!KINDS[s.kind].sound;

// ── الأجهزة الحية: كل جهاز يُفتح مرة واحدة ويُستعمل في المعاينة والمصغرات والمؤشر.
const live = new Map();
function open(kind, id) {
  const key = `${kind}:${id}`;
  if (!live.has(key)) live.set(key, navigator.mediaDevices.getUserMedia(kind === 'video' ? { video: { ...(id ? { deviceId: { exact: id } } : {}), width: { ideal: 1280 }, height: { ideal: 720 } } } : { audio: { ...(id ? { deviceId: { exact: id } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).catch(e => { live.delete(key); throw e; }));
  return live.get(key);
}
function Camera({ id }) {
  const ref = useRef(), [err, setErr] = useState(false);
  useEffect(() => { let on = true; setErr(false); open('video', id).then(s => { if (on && ref.current) ref.current.srcObject = s; }, () => on && setErr(true)); return () => { on = false; }; }, [id]);
  return err ? html`<div class="off">الكاميرا غير موصولة أو يستعملها برنامج ثاني</div>` : html`<video ref=${ref} class="fill" autoplay muted playsinline />`;
}
function Timer({ o, since }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 500); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.round(Number(o.minutes) * 60 - (since ? (Date.now() - since) / 1000 : 0)));
  return html`<div class="card"><span>${o.mode === 'down' ? o.title : 'الساعة الآن'}</span><b class="num" style="font-size:14cqw">${o.mode === 'down' ? mmss(left) : new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</b></div>`;
}
function Slides({ o }) {
  const [i, set] = useState(0);
  useEffect(() => { const t = setInterval(() => set(x => x + 1), Number(o.every) * 1000); return () => clearInterval(t); }, [o.every]);
  return html`<img class="fill" src=${media(o.paths[i % o.paths.length])} />`;
}
function Picture({ s, since, small }) {
  const o = s.opts;
  if (s.kind === 'camera' || s.kind === 'capture') return html`<${Camera} id=${o.device} />`;
  if (s.kind === 'image') return html`<img class="fill" src=${media(o.path)} />`;
  if (s.kind === 'video') return html`<video key=${since} class="fill" src=${media(o.path)} muted autoplay=${!small && !!since} loop=${o.end === 'loop'} preload="metadata" />`;
  if (s.kind === 'slides') return html`<${Slides} o=${o} />`;
  if (s.kind === 'text') return html`<div class=${`card ${o.style}`}><img src=${LOGO} /><b>${o.text}</b><span>${ORG}</span></div>`;
  if (s.kind === 'timer') return html`<${Timer} o=${o} since=${since} />`;
  return html`<div class="off"><b>${KINDS[s.kind].name}</b>تظهر صورته بعد ربط محرك البث</div>`;
}
function View({ s, layers, since, small }) {
  const card = s.kind === 'text' || s.kind === 'timer', L = layers;
  return html`<div class="view"><${Picture} key=${s.id} s=${s} since=${since} small=${small} />
    ${L && !card && html`${L.logo.on && html`<img class="lg" src=${LOGO} />`}${L.lower.on && html`<div class=${`lw ${L.ticker.on ? 'up' : ''}`}><i><img src=${LOGO} /></i><div><b>${L.lower.name}</b><span>${L.lower.role}</span></div></div>`}${L.ticker.on && html`<div class="tk">${L.ticker.text}</div>`}`}</div>`;
}

// ── مؤشر الصوت: من الميكروفون الحقيقي. المصادر الأخرى يقيسها المحرك بعد ربطه.
let ctx;
function Meter({ s }) {
  const ref = useRef();
  useEffect(() => {
    if (s.kind !== 'mic') return;
    let on = true, raf, node;
    open('audio', s.opts.device).then(stream => {
      if (!on) return;
      ctx ||= new AudioContext(); ctx.resume();
      const a = ctx.createAnalyser(); a.fftSize = 1024; node = ctx.createMediaStreamSource(stream); node.connect(a);
      const buf = new Float32Array(a.fftSize); let v = 0;
      const draw = () => { if (!on) return; a.getFloatTimeDomainData(buf); let p = 0; for (const x of buf) p = Math.max(p, Math.abs(x)); const db = 20 * Math.log10(p || 1e-6) + toDb(ref.vol); const t = ref.muted ? 0 : Math.max(0, Math.min(100, (db + 60) / 60 * 100)); v = Math.max(t, v - 2); if (ref.current) ref.current.style.height = `${100 - v}%`; raf = requestAnimationFrame(draw); };
      draw();
    }, () => {});
    return () => { on = false; cancelAnimationFrame(raf); node?.disconnect(); };
  }, [s.kind, s.opts.device]);
  ref.vol = s.vol; ref.muted = s.muted;
  return html`<div class="met" role="img" aria-label=${`مستوى ${s.name}`}><i ref=${ref} /></div>`;
}

function Dialog({ title, narrow, onClose, children }) {
  useEffect(() => { const k = e => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return html`<div class="dim"><div class=${`dlg ${narrow ? 'nar' : ''}`} role="dialog" aria-label=${title}><header><span>${title}</span><button class="x" aria-label="إغلاق" onClick=${onClose}>×</button></header>${children}</div></div>`;
}
const Switch = ({ on, label, set }) => html`<button class=${`b s ${on ? 'ok' : ''}`} style="width:64px" aria-pressed=${on} aria-label=${label} onClick=${() => set(!on)}>${on ? 'شغال' : 'مطفي'}</button>`;

function Fields({ kind, o, set }) {
  const [devs, setDevs] = useState([]);
  useEffect(() => { const load = () => navigator.mediaDevices.enumerateDevices().then(setDevs); load(); navigator.mediaDevices.addEventListener('devicechange', load); return () => navigator.mediaDevices.removeEventListener('devicechange', load); }, []);
  const type = { camera: 'videoinput', capture: 'videoinput', mic: 'audioinput', pc: 'audiooutput' }[kind];
  return KINDS[kind].fields.map(f => {
    const v = o[f.key], put = x => set({ ...o, [f.key]: x });
    if (f.type === 'flag') return html`<div class="f sw" key=${f.key}><span>${f.label}</span><${Switch} on=${v} label=${f.label} set=${put} /></div>`;
    if (f.type === 'file') { const names = (f.many ? v : v ? [v] : []).map(base); return html`<div class="f" key=${f.key}><span>${f.label}</span><div class="file"><button class="b" onClick=${async () => { const r = await minbar.call('pick', f.ext, f.many); if (r.ok?.length) put(f.many ? r.ok : r.ok[0]); }}>اختر من الجهاز</button><span dir="auto">${names.length > 1 ? `${names.length} ملفات` : names[0] || 'لم تختر بعد'}</span></div></div>`; }
    if (f.type === 'device') { const list = devs.filter(d => d.kind === type && d.deviceId && d.deviceId !== 'communications'); return html`<label class="f" key=${f.key}><span>${f.label}</span><select class="in" value=${v} onChange=${e => put(e.target.value)}><option value="">${type ? list.length ? 'الأساسي في الجهاز' : 'لا يوجد جهاز موصول' : 'تظهر القائمة بعد ربط المحرك'}</option>${list.filter(d => d.deviceId !== 'default').map((d, i) => html`<option value=${d.deviceId}>${d.label || `جهاز ${i + 1}`}</option>`)}</select></label>`; }
    return html`<label class="f" key=${f.key}><span>${f.label}</span>${f.type === 'list' ? html`<select class="in" value=${v} onChange=${e => put(e.target.value)}>${f.options.map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>` : html`<input class="in" dir="auto" placeholder=${f.hint} value=${v} onInput=${e => put(e.target.value)} />`}</label>`;
  });
}
function SourceDialog({ st, edit, act, onClose }) {
  const [kind, setKind] = useState(edit?.kind || 'camera'), [o, setO] = useState(edit?.opts || defaults('camera')), [name, setName] = useState(edit?.name || ''), [err, setErr] = useState('');
  const k = KINDS[kind], auto = useMemo(() => { const n = st.sources.filter(s => s.kind === kind).length; return n ? `${k.name} ${n + 1}` : k.name; }, [kind]);
  const save = async () => { const e = problem(kind, o); if (e) return setErr(e); const r = edit ? await act('editSource', edit.id, { name, opts: o }) : await act('addSource', { kind, name: name || auto, opts: o }); if (r) onClose(); };
  const form = html`<div class="form"><h2>${k.name}</h2><p>${k.hint}</p><label class="f"><span>الاسم في البرنامج</span><input class="in" placeholder=${auto} value=${name} onInput=${e => setName(e.target.value)} /></label><${Fields} key=${kind} kind=${kind} o=${o} set=${x => { setO(x); setErr(''); }} /></div>`;
  return html`<${Dialog} title=${edit ? `إعدادات ${edit.name}` : 'إضافة مصدر'} narrow=${!!edit} onClose=${onClose}>
    ${edit ? form : html`<div class="two"><div class="kinds">${GROUPS.map(([g, ks]) => html`<div><small>${g}</small><div>${ks.map(x => html`<button class=${x === kind ? 'on' : ''} aria-pressed=${x === kind} onClick=${() => { setKind(x); setO(defaults(x)); setErr(''); }}>${KINDS[x].name}</button>`)}</div></div>`)}</div>${form}</div>`}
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
function Settings({ st, act, onClose }) {
  const [k, setK] = useState({});
  return html`<${Dialog} title="الإعدادات" onClose=${onClose}><div class="form"><label class="f"><span>جودة البث</span><select class="in" value=${st.quality} onChange=${e => act('setInfo', { quality: e.target.value })}><option value="480">480p، للنت الضعيف</option><option value="720">720p</option><option value="1080">1080p</option></select></label>
    <p>رابط الخادم ومفتاح البث تأخذهم من صفحة «بث مباشر» في كل منصة. المفتاح يُحفظ مشفراً على هذا الجهاز ولا يظهر بعد حفظه.</p>
    ${st.platforms.map(p => html`<div style="display:grid;grid-template-columns:90px 1fr 1fr auto;gap:8px;align-items:center"><b>${p.name}</b><input class="in" dir="ltr" aria-label=${`خادم ${p.name}`} placeholder="rtmps://" defaultValue=${p.server} value=${k[p.id]?.server ?? p.server} onInput=${e => setK({ ...k, [p.id]: { ...k[p.id], server: e.target.value } })} /><input class="in" dir="ltr" type="password" autocomplete="off" aria-label=${`مفتاح ${p.name}`} placeholder=${p.hasKey ? 'محفوظ' : 'مفتاح البث'} value=${k[p.id]?.key ?? ''} onInput=${e => setK({ ...k, [p.id]: { ...k[p.id], key: e.target.value } })} /><button class="b ok" disabled=${!k[p.id]} onClick=${async () => { if (await act('setPlatform', p.id, k[p.id])) setK(({ [p.id]: _, ...x }) => x); }}>حفظ</button></div>`)}</div></${Dialog}>`;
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

function App() {
  const [st, setSt] = useState(null), [dlg, setDlg] = useState(null), [toast, setToast] = useState(''), [events, setEvents] = useState([]), [now, setNow] = useState(Date.now()), [since, setSince] = useState(0), [stepAt, setStepAt] = useState(0);
  const act = async (name, ...a) => {
    const r = await minbar.call(name, ...a);
    if (r.error) { setToast(r.error); clearTimeout(act.t); act.t = setTimeout(() => setToast(''), 4500); return null; }
    setSt(old => { if (old && r.ok.program !== old.program) { setSince(Date.now()); setEvents(e => [{ at: new Date(), text: `خرج: ${r.ok.sources.find(s => s.id === r.ok.program).name}` }, ...e].slice(0, 40)); } return r.ok; });
    return r.ok;
  };
  useEffect(() => { act('state'); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { const k = e => { if (dlg || /INPUT|SELECT/.test(e.target.tagName) || !st) return; const m = /^F(\d+)$/.exec(e.key); if (m) { const s = st.sources.filter(x => !sound(x))[m[1] - 1]; if (s) { e.preventDefault(); act('setPreview', s.id); } } if (e.code === 'Space') { e.preventDefault(); act('take'); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [st, dlg]);
  if (!st) return null;
  const vis = st.sources.filter(s => !sound(s)), get = id => st.sources.find(s => s.id === id), pv = get(st.preview), pg = get(st.program), pro = st.mode === 'pro';
  const mics = st.sources.filter(s => s.kind === 'mic'), cur = st.rundown[st.step];
  const warn = !mics.length ? ['لا يوجد ميكروفون', 'لن يسمع المشاهدون المتحدث.'] : mics.every(m => m.muted) ? [`${mics.length > 1 ? 'كل الميكروفونات مكتومة' : `${mics[0].name} مكتوم`}`, 'افتحه قبل البدء.'] : null;
  const next = async () => { if (await act('next')) setStepAt(Date.now()); };
  return html`<div class=${`shell ${pro ? '' : 'simple'}`}>
    <div class="top"><img src=${LOGO} alt="شعار الهيئة" /><div><input class="ttl big" placeholder="عنوان البث" aria-label="عنوان البث" value=${st.title} onChange=${e => act('setInfo', { title: e.target.value })} /><br /><input class="ttl" placeholder="المكان" aria-label="المكان" value=${st.place} onChange=${e => act('setInfo', { place: e.target.value })} /></div>
      <div class="seg">${[['pro', 'احترافي'], ['simple', 'بسيط']].map(([k, t]) => html`<button class=${st.mode === k ? 'on' : ''} aria-pressed=${st.mode === k} onClick=${() => act('setInfo', { mode: k })}>${t}</button>`)}</div><button class="b" style="background:#0f4439;border-color:#3f8473" onClick=${() => setDlg({ t: 'settings' })}>الإعدادات</button><span class="sp" /><span class="num" style="font-size:20px;font-weight:700">${new Date(now).toLocaleTimeString('en-GB')}</span><button class="go" disabled title="زر البدء يشتغل بعد ربط محرك البث">ابدأ البث</button></div>
    <div class="body">
      ${pro && html`<div class="pan"><div class="h"><span>ترتيب الفقرات</span><button class="b s" onClick=${() => setDlg({ t: 'rundown' })}>تعديل</button></div><div class="scroll">${!st.rundown.length && html`<div class="empty">رتّب فقرات البث هنا، وبعدها تتنقل بينها بضغطة واحدة.</div>`}${st.rundown.map((r, i) => html`<button class=${`row ${i === st.step ? 'now' : i === st.step + 1 ? 'nxt' : ''}`} onClick=${() => act('setPreview', r.source)}><b>${i + 1}</b><span><b>${r.name}</b><small>${i === st.step ? 'الآن' : i === st.step + 1 ? 'التالية' : get(r.source).name}</small></span><span class="num">${mmss(r.seconds)}</span></button>`)}</div>
        ${!!st.rundown.length && html`<div style="padding:10px 12px;display:flex;flex-direction:column;gap:8px">${cur && html`<div style="display:flex;justify-content:space-between"><span>باقي على الفقرة</span><b class="num" style="font-size:18px">${mmss(stepAt ? cur.seconds - Math.floor((now - stepAt) / 1000) : cur.seconds)}</b></div>`}<button class="b y" style="height:46px;font-size:16px" disabled=${st.step >= st.rundown.length - 1} onClick=${next}>${st.step < 0 ? 'ابدأ الفقرات' : 'الفقرة التالية'}</button>${st.step >= 0 && html`<button class="b s" onClick=${() => { setStepAt(0); act('resetRundown'); }}>رجوع للبداية</button>`}</div>`}</div>`}
      <div class="col"><div class="mons"><div class="pan mon"><div class="h"><span>المعاينة</span><span class="sub" style="color:#fff">${pv.name}</span></div><${View} s=${pv} layers=${st.layers} since=${0} /></div>
        <div class="pan trans"><button class="cut" onClick=${() => act('take')}>قطع</button><button class="b" disabled title="يشتغل بعد ربط المحرك">تلاشي</button><button class="b" disabled title="يشتغل بعد ربط المحرك">انزلاق</button><button class="b" disabled title="يشتغل بعد ربط المحرك">فاصل الهيئة</button></div>
        <div class="pan mon pg"><div class="h"><span>الخرج</span><span class="sub" style="color:#fff">${pg.name}</span></div><${View} s=${pg} layers=${st.layers} since=${since || 1} /></div></div>
        <div class="pan"><div class="h"><span>المصادر</span><span style="display:flex;gap:6px"><button class="b s" onClick=${() => setDlg({ t: 'source', edit: pv })}>إعدادات «${pv.name}»</button><button class="b s y" onClick=${() => setDlg({ t: 'source' })}>+ إضافة مصدر</button></span></div><div class="strip">${vis.map((s, i) => html`<button key=${s.id} class=${`src ${s.id === st.program ? 'pg' : s.id === st.preview ? 'pv' : ''}`} onClick=${() => act('setPreview', s.id)} onDblClick=${() => setDlg({ t: 'source', edit: s })}><${View} s=${s} small /><span class="n"><em>${s.name}</em><span class="num">${i < 12 ? `F${i + 1}` : ''}</span></span></button>`)}</div></div>
        <div class="low"><${Mixer} st=${st} act=${act} />${pro && html`<${Layers} st=${st} act=${act} />`}</div></div>
      <div class="col"><div class="pan"><div class="h"><span>المنصات</span></div>${st.platforms.map(p => html`<div class="plat"><b>${p.name}</b><${Switch} on=${p.on} label=${p.name} set=${on => act('setPlatform', p.id, { on })} /></div>`)}</div>
        <div class="pan" style="flex:1"><div class="h"><span>سجل البث</span></div><div class="scroll">${!events.length && html`<div class="empty">هنا يظهر كل ما يحدث أثناء البث.</div>`}${events.map(e => html`<div class="ev"><small class="num">${e.at.toLocaleTimeString('en-GB')}</small> ${e.text}</div>`)}</div></div>
        ${warn && html`<div class="warn" role="status"><b>${warn[0]}</b><span>${warn[1]}</span>${mics.length ? html`<button class="b" style="background:#231a02;color:#fff" onClick=${() => act('setAudio', mics[0].id, { muted: false })}>افتح الصوت</button>` : html`<button class="b" style="background:#231a02;color:#fff" onClick=${() => setDlg({ t: 'source' })}>أضف ميكروفوناً</button>`}</div>`}</div>
    </div>
    ${dlg?.t === 'source' && html`<${SourceDialog} st=${st} edit=${dlg.edit} act=${act} onClose=${() => setDlg(null)} />`}${dlg?.t === 'rundown' && html`<${RundownDialog} st=${st} act=${act} onClose=${() => setDlg(null)} />`}${dlg?.t === 'settings' && html`<${Settings} st=${st} act=${act} onClose=${() => setDlg(null)} />`}
    ${toast && html`<div class="toast" role="alert">${toast}</div>`}</div>`;
}
render(html`<${App} />`, document.getElementById('app'));
