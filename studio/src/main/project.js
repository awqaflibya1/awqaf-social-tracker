// حالة البرنامج المحفوظة: المصادر والفقرات والطبقات والمنصات. مستقلة عن المحرك والواجهة.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CAP, isSize, kbps, USUAL } from '../shared/quality.js';
import { defaults, KINDS, problem } from '../shared/kinds.js';

const PLATFORMS = [['facebook', 'فيسبوك', 'rtmps://live-api-s.facebook.com:443/rtmp/'], ['youtube', 'يوتيوب', 'rtmp://a.rtmp.youtube.com/live2'], ['tiktok', 'تيك توك', ''], ['instagram', 'إنستغرام', '']];
const fresh = () => ({
  version: 1, title: '', place: '', mode: 'pro', route: 'direct', rec: { size: 'same', kbps: 12000 }, relay: { name: '', host: '', size: '1080', kbps: 8000 }, speed: 500,
  sources: [{ id: 'wait', kind: 'text', name: 'شاشة الانتظار', opts: { ...defaults('text'), text: 'يبدأ البث بعد قليل' }, vol: 75, muted: false }],
  preview: 'wait', program: 'wait', rundown: [], step: -1,
  layers: { logo: { on: true }, lower: { on: false, name: '', role: '' }, ticker: { on: false, text: '' } },
  platforms: PLATFORMS.map(([id, name, server]) => ({ id, name, server, on: false, size: '1080', kbps: USUAL[1080] })),
});
const bad = text => { throw new Error(text); };
const clean = (v, n = 200) => String(v ?? '').trim().slice(0, n);

export class Project {
  // seal/open: تشفير مفاتيح البث (من نظام التشغيل). لا تُحفظ المفاتيح أبداً بنص ظاهر.
  constructor(dir, { seal, open }) {
    this.file = path.join(dir, 'project.json'); this.keyFile = path.join(dir, 'keys.json');
    Object.assign(this, { seal, open });
    fs.mkdirSync(dir, { recursive: true });
    this.state = this.read(this.file, fresh());
    for (const p of this.state.platforms) if (!isSize(p.size)) { p.size = isSize(this.state.quality) ? this.state.quality : '1080'; p.kbps = USUAL[p.size]; } delete this.state.quality; // ملفات الإصدار 0.1
    this.keys = this.read(this.keyFile, {});
  }
  read(f, empty) {
    let raw; try { raw = fs.readFileSync(f, 'utf8'); } catch { return empty; }
    try { return { ...empty, ...JSON.parse(raw) }; } catch { fs.renameSync(f, `${f}.${Date.now()}.bad`); return empty; } // ملف تالف: يُحتفظ به جانباً
  }
  write(f, data) { const t = `${f}.tmp`; fs.writeFileSync(t, JSON.stringify(data, null, 1), { mode: 0o600 }); fs.renameSync(t, f); }
  save() { this.write(this.file, this.state); return this.view(); }
  view() { return { ...structuredClone(this.state), uhd: this.uhd(), hasRelay: !!this.keys.relay, platforms: this.state.platforms.map(p => ({ ...p, hasKey: !!this.keys[p.id] })) }; }
  source(id) { return this.state.sources.find(s => s.id === id) || bad('المصدر غير موجود'); }
  visual(id) { const s = this.source(id); return KINDS[s.kind].sound ? bad('هذا مصدر صوت') : s; }

  addSource({ kind, name, opts }) {
    const o = { ...defaults(Object.hasOwn(KINDS, kind) ? kind : bad('نوع المصدر غير معروف')), ...opts }, e = problem(kind, o);
    if (e) bad(e);
    const s = { id: randomUUID().slice(0, 8), kind, name: clean(name, 60) || KINDS[kind].name, opts: o, vol: 75, muted: !!KINDS[kind].sound };
    this.state.sources.push(s);
    if (!KINDS[kind].sound) this.state.preview = s.id;
    this.save(); return s.id;
  }
  editSource(id, { name, opts }) {
    const s = this.source(id), o = { ...s.opts, ...opts }, e = problem(s.kind, o);
    if (e) bad(e);
    s.name = clean(name, 60) || s.name; s.opts = o; return this.save();
  }
  removeSource(id) {
    const st = this.state, s = this.source(id);
    if (st.program === id) bad('المصدر على الهواء الآن. بدّله أولاً ثم احذفه');
    if (!KINDS[s.kind].sound && st.sources.filter(x => !KINDS[x.kind].sound).length === 1) bad('لا يمكن حذف آخر مصدر صورة');
    st.sources = st.sources.filter(x => x !== s);
    st.rundown = st.rundown.filter((r, i) => { if (r.source !== id) return true; if (i <= st.step) st.step--; return false; });
    if (st.preview === id) st.preview = st.program;
    return this.save();
  }
  setPreview(id) { this.state.preview = this.visual(id).id; return this.save(); }
  take() { const s = this.state; [s.program, s.preview] = [s.preview, s.program]; return this.save(); }
  setAudio(id, { vol, muted }) {
    const s = this.source(id);
    if (vol !== undefined) s.vol = Math.max(0, Math.min(100, Math.round(Number(vol)) || 0));
    if (muted !== undefined) s.muted = !!muted;
    return this.save();
  }
  setRundown(items) {
    if (!Array.isArray(items) || items.length > 100) bad('ترتيب الفقرات غير صحيح');
    this.state.rundown = items.map(r => ({ name: clean(r.name, 80) || this.visual(r.source).name, source: this.visual(r.source).id, seconds: Math.max(0, Math.min(86400, Math.round(Number(r.seconds)) || 0)) }));
    this.state.step = Math.min(this.state.step, items.length - 1);
    return this.save();
  }
  // الفقرة التالية تخرج على الهواء، والتي بعدها تجهز في المعاينة.
  next() {
    const s = this.state, n = s.step + 1;
    if (n >= s.rundown.length) bad('هذه آخر فقرة');
    s.step = n; s.program = s.rundown[n].source; s.preview = (s.rundown[n + 1] || s.rundown[n]).source;
    return this.save();
  }
  resetRundown() { this.state.step = -1; if (this.state.rundown[0]) this.state.preview = this.state.rundown[0].source; return this.save(); }
  setLayer(key, v) {
    const l = Object.hasOwn(this.state.layers, key) ? this.state.layers[key] : bad('الطبقة غير معروفة');
    for (const k of Object.keys(l)) if (v[k] !== undefined) l[k] = k === 'on' ? !!v[k] : clean(v[k]);
    if (l.on && key === 'lower' && !l.name) { l.on = false; this.save(); bad('اكتب اسم المتحدث أولاً'); }
    if (l.on && key === 'ticker' && !l.text) { l.on = false; this.save(); bad('اكتب نص الشريط أولاً'); }
    return this.save();
  }
  setInfo(v) {
    const s = this.state;
    if (v.title !== undefined) s.title = clean(v.title); if (v.place !== undefined) s.place = clean(v.place);
    if (['pro', 'simple'].includes(v.mode)) s.mode = v.mode;
    if (v.route === 'direct' || v.route === 'server' && (this.keys.relay || bad('اربط البرنامج بالسيرفر أولاً'))) s.route = v.route;
    if (v.rec) { const size = v.rec.size === 'same' || isSize(v.rec.size) ? v.rec.size : s.rec.size; s.rec = { size, kbps: kbps(v.rec.kbps, size) || s.rec.kbps }; }
    if (v.relay) this.quality(s.relay, v.relay);
    if (v.speed !== undefined) s.speed = Math.max(100, Math.min(3000, Math.round(Number(v.speed)) || 500));
    return this.save();
  }
  quality(o, { size, kbps: k }) { if (size !== undefined && isSize(size) && size !== o.size) { o.size = size; o.kbps = USUAL[size]; } if (k !== undefined) o.kbps = kbps(k, o.size); }
  // رمز الربط يخرج من برنامج السيرفر، وفيه العنوان والمنفذ وكلمة السر.
  setRelay(code) {
    let r; try { r = readCode(code); } catch { bad('رمز الربط غير صحيح. انسخه كاملاً من السيرفر'); }
    this.keys.relay = this.seal(JSON.stringify(r)); this.write(this.keyFile, this.keys); Object.assign(this.state.relay, { name: r.n, host: `${r.h}:${r.p}` }); this.state.route = 'server'; return this.save();
  }
  setPlatform(id, { on, server, key, size, kbps: k }) {
    const p = this.state.platforms.find(x => x.id === id) || bad('المنصة غير معروفة');
    if (server !== undefined) { const u = clean(server, 500); if (u && !/^rtmps?:\/\/\S+$/i.test(u)) bad('رابط الخادم يبدأ بـ rtmp:// أو rtmps://'); p.server = u; }
    if (key !== undefined) { const k = clean(key, 500); if (k) this.keys[id] = this.seal(k); else delete this.keys[id]; this.write(this.keyFile, this.keys); }
    this.quality(p, { size, kbps: k });
    if (on !== undefined) p.on = !!on;
    if (p.on && (!p.server || !this.keys[id])) { p.on = false; this.save(); bad(`${p.name}: أضف رابط الخادم ومفتاح البث من الإعدادات`); }
    return this.save();
  }
  // إلى أين يخرج البث الآن: السيرفر وحده، أو كل منصة مفعّلة.
  targets() {
    const s = this.state, q = o => ({ height: Number(o.size), kbps: o.kbps });
    if (s.route === 'server') { if (!this.keys.relay) return []; const r = JSON.parse(this.open(this.keys.relay)); return [{ id: 'relay', server: `srt://${r.h}:${r.p}?mode=caller&latency=1000000&passphrase=${r.k}`, key: '', ...q(s.relay) }]; }
    return s.platforms.filter(p => p.on && this.keys[p.id]).map(p => ({ id: p.id, server: p.server, key: this.open(this.keys[p.id]), ...q(p) }));
  }
  // «نفس البث»: يأخذ أعلى ما يُبث، فلا يتعب الجهاز بترميز ثاني.
  recorder() {
    const { rec } = this.state; if (rec.size !== 'same') return { height: Number(rec.size), kbps: rec.kbps };
    const top = this.outs().sort((a, b) => b.height - a.height || b.kbps - a.kbps)[0]; return top || { height: 1080, kbps: USUAL[1080] };
  }
  outs() { const s = this.state, q = o => ({ height: Number(o.size), kbps: o.kbps }); return s.route === 'server' ? [q(s.relay)] : s.platforms.filter(p => p.on && this.keys[p.id]).map(q); }
  uhd() { return [...this.outs(), this.recorder()].some(o => o.height > 1080); }
  over() { return this.state.route === 'server' ? [] : this.state.platforms.filter(p => p.on && Number(p.size) > (CAP[p.id] || 9999)); }
}
export const makeCode = r => `bth1-${Buffer.from(JSON.stringify(r)).toString('base64url')}`;
export function readCode(code) {
  const r = JSON.parse(Buffer.from(/^bth1-([\w-]+)$/.exec(String(code).trim())[1], 'base64url').toString());
  if (!/^[\w.-]{1,200}$/.test(r.h) || !(Number.isInteger(r.p) && r.p > 1023 && r.p < 65536) || !/^[0-9a-f]{24,64}$/.test(r.k)) throw new Error('bad');
  return { h: r.h, p: r.p, k: r.k, n: clean(r.n, 60) };
}
