// يبقي المحرك مطابقاً للمشروع: كل تغيير يُحفظ في المشروع أولاً، ثم تُرسل الفروق فقط إلى المحرك.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { KINDS } from '../shared/kinds.js';
import { DEVICE, level, spec } from './mapping.js';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export class Studio extends EventEmitter {
  constructor({ project, engine, boot, dir, videos, feed = () => '' }) {
    super(); Object.assign(this, { project, engine, boot, videos, feed, images: path.join(dir, 'render') });
    fs.mkdirSync(this.images, { recursive: true });
    this.queue = Promise.resolve(); this.reset(); this.live = null; this.targets = {}; this.recording = '';
    engine.on('picture', p => p.name === 'still' ? this.gotStill?.(p) : this.emit('picture', p));
    engine.on('target', t => { if (!this.live) return; if (t.id === 'relay' && t.why) t.why = t.why.includes('مفتاح') ? 'السيرفر رفض الاتصال. انسخ رمز الربط منه من جديد' : 'تعذر الوصول إلى السيرفر. تأكد أنه شغال وأن النت موصول'; this.targets[t.id] = { state: t.state, why: t.why }; const n = this.name(t.id); this.note(t.state === 'live' ? `${n}: البث وصل` : t.state === 'retry' ? `${n}: انقطع، يحاول الاتصال من جديد` : `${n}: ${t.why || 'توقف'}`, t.state !== 'live'); this.status(); });
    engine.on('record', r => { if (!r.on) this.recording = ''; if (r.why) this.note(`التسجيل: ${r.why}`, true); this.status(); });
    engine.on('ended', e => { const s = this.project.state.sources.find(x => x.id === e.id); if (s?.kind === 'video' && s.opts.end === 'back' && this.project.state.program === s.id && this.project.state.preview !== s.id) this.do('take', 'fade'); });
    engine.on('lost', why => this.recover(why));
  }
  reset() { this.applied = new Map(); this.audio = new Map(); this.layers = {}; this.pv = this.pg = null; this.ready = false; }
  name(id) { return id === 'relay' ? this.project.state.relay.name || 'السيرفر' : this.project.state.platforms.find(p => p.id === id)?.name || id; }
  note(text, bad = false) { this.emit('note', { text, bad, at: Date.now() }); }
  status() { this.emit('status', this.view()); }
  view() { return { ready: this.ready, live: this.live?.at || 0, targets: this.targets, recording: !!this.recording, folder: this.videos }; }
  image(name) { return path.join(this.images, `${name.replace(/[^a-z0-9-]/gi, '')}.png`); }

  async start() {
    this.uhd = this.project.uhd();
    await this.engine.start({ ...this.boot, height: this.uhd ? 2160 : 1080, fps: 30 });
    this.reset(); this.ready = true; await this.sync(); this.status();
  }
  async recover(why) {
    const was = this.live; this.reset(); this.recording = ''; this.status(); this.note(`توقف محرك البث (${why})، يعاد تشغيله`, true);
    this.tries = Date.now() - (this.lastTry || 0) < 20000 ? (this.tries || 0) + 1 : 0; this.lastTry = Date.now();
    if (this.tries >= 3) { this.live = null; this.note('محرك البث لا يعمل على هذا الجهاز', true); return this.status(); }
    try { await this.start(); this.note('رجع محرك البث'); if (was) { this.live = null; await this.goLive(true); } } catch (e) { this.note(e.message, true); }
  }
  run(fn) { const p = this.queue.then(fn); this.queue = p.catch(() => {}); return p; }
  // تغيير في المشروع ثم مزامنة. إن رفض المحرك مصدراً جديداً يُحذف من المشروع بدل أن يبقى معطلاً.
  do(method, ...a) {
    return this.run(async () => {
      const with_ = method === 'take' || method === 'next' ? a.shift() || 'cut' : null;
      const v0 = method === 'setInfo' ? a[0] : method === 'setPlatform' ? a[1] : {}, busy = this.live || this.recording;
      if (busy && (method === 'setRelay' || ['route', 'rec', 'relay', 'size', 'kbps'].some(k => v0[k] !== undefined))) throw new Error('لا تتغير الجودة ولا الطريق أثناء البث أو التسجيل');
      const r = this.project[method](...a);
      if (method === 'addSource') {
        try { await this.sync('cut', r); } catch (e) { const s = this.project.state; if (s.preview === r) s.preview = s.program; this.project.removeSource(r); await this.sync().catch(() => {}); throw e; }
      } else if (!busy && this.uhd !== this.project.uhd() && this.ready) { await this.engine.stop(); await this.start(); }
      else await this.sync(with_);
      const v = this.project.view(); this.emit('state', v); return v;
    });
  }
  async sync(transition = 'cut', fresh = null) {
    if (!this.ready) return;
    const st = this.project.state, e = this.engine, ids = new Set(st.sources.map(s => s.id)), mics = st.sources.filter(s => s.kind === 'mic').map(s => s.id);
    // الميكروفونات أولاً، لأن خفض ملفات الصوت يعتمد عليها.
    for (const s of [...st.sources].sort((a, b) => (b.kind === 'mic') - (a.kind === 'mic'))) {
      const { delay = 0, ...want } = spec(s, { image: n => this.image(n), mics, uhd: this.uhd, feed: this.feed }), now = this.applied.get(s.id);
      if (!now) { try { await e.call('add', { id: s.id, ...want }); } catch (x) { if (s.id === fresh) throw x; this.note(`${s.name}: ${x.message}`, true); continue; } }
      else if (now.kind !== want.kind) { await e.call('remove', { id: s.id }); await e.call('add', { id: s.id, ...want }); this.audio.delete(s.id); }
      else if (!same(now, want)) await e.call('update', { id: s.id, ...want });
      this.applied.set(s.id, want);
      const a = { ...level(s), delay }; if (!same(this.audio.get(s.id), a)) { await e.call('audio', a); this.audio.set(s.id, a); }
    }
    if (this.applied.has(st.preview) && this.pv !== st.preview) { await e.call('preview', { id: st.preview }); this.pv = st.preview; }
    if (this.applied.has(st.program) && this.pg !== st.program) { const s = this.project.source(st.program); await e.call('take', { id: st.program, with: this.pg ? transition || 'cut' : 'cut', ms: st.speed, restart: s.kind === 'video' && !!s.opts.restart }); this.pg = st.program; }
    for (const id of [...this.applied.keys()]) if (!ids.has(id)) { await e.call('remove', { id }); this.applied.delete(id); this.audio.delete(id); }
    await this.syncLayers();
  }
  async syncLayers() {
    const st = this.project.state, k = this.uhd ? 2 : 1, card = ['text', 'timer'].includes(this.project.source(st.program).kind); // بطاقات الهيئة فيها شعارها
    for (const [id, y] of [['logo', 0], ['lower', 0], ['ticker', 1012]]) {
      const f = this.image(`layer-${id}`); if (!fs.existsSync(f)) continue;
      const want = { id, x: 0, y, on: st.layers[id].on && !card, settings: { file: f, unload: false, v: this.stamp?.[id] || 0 }, filters: id === 'ticker' ? [{ kind: 'scroll_filter', settings: { speed_x: -140 * k, loop: true, limit_cx: true, cx: 1920 * k } }] : [] };
      if (!same(this.layers[id], want)) { await this.engine.call('layer', want); this.layers[id] = want; }
    }
  }
  // صور ترسمها الواجهة: النصوص والعداد والطبقات. تُكتب كاملة ثم تُستبدل، فلا يقرأ المحرك نصف صورة.
  putImage(name, png) {
    if (!/^(card-[a-z0-9]+|layer-(logo|lower|ticker))$/.test(name) || !(png?.byteLength > 8) || png.byteLength > 2e7) throw new Error('صورة غير صالحة');
    const f = this.image(name); fs.writeFileSync(`${f}.tmp`, Buffer.from(png)); fs.renameSync(`${f}.tmp`, f);
    if (name.startsWith('layer-')) { (this.stamp ||= {})[name.slice(6)] = Date.now(); return this.run(() => this.ready && this.syncLayers()).then(() => true); }
    return true;
  }
  async addStill(input, toPng) {
    const pic = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('تعذر أخذ اللقطة')), 5000); this.gotStill = p => { clearTimeout(t); this.gotStill = null; ok(p); }; this.engine.call('still').catch(no); });
    const tmp = path.join(this.images, 'still.png'); fs.writeFileSync(tmp, toPng(pic));
    const add = this.project.addSource.bind(this.project);
    return this.run(async () => { const id = add(input); fs.renameSync(tmp, this.image(`still-${id}`)); await this.sync(); const v = this.project.view(); this.emit('state', v); return v; });
  }
  async devices(kind) {
    const d = DEVICE[kind]; if (!d || !this.ready) return [];
    // لينكس: أسماء الكاميرات من النظام مباشرة، لأن سؤال وحدة linux-v4l2 عنها قد يُسقط المحرك.
    if (process.platform === 'linux' && d[0] === 'v4l2_input') { const root = '/sys/class/video4linux'; try { return fs.readdirSync(root).sort().map(v => ({ name: fs.readFileSync(`${root}/${v}/name`, 'utf8').trim() || v, value: `/dev/${v}` })); } catch { return []; } }
    return (await this.engine.call('devices', { kind: d[0], prop: d[1] })).items.filter(x => x.name && x.value !== '' && x.value !== 'default').map(x => ({ name: x.name, value: String(x.value) }));
  }

  // ما يمنع البدء (bad) وما ينبه فقط (warn).
  checks() {
    const st = this.project.state, mics = st.sources.filter(s => s.kind === 'mic'), t = this.project.targets(), out = [];
    out.push({ name: 'المحرك', level: this.ready ? 'ok' : 'bad', note: this.ready ? 'يعمل' : 'متوقف' });
    out.push({ name: 'المنصات', level: t.length ? 'ok' : 'bad', note: t.length ? t.map(x => this.name(x.id)).join('، ') : 'شغّل منصة واحدة على الأقل، أو اربط السيرفر' });
    const sound = st.sources.some(s => (KINDS[s.kind].sound || s.opts.audio) && !s.muted);
    out.push({ name: 'الصوت', level: !sound ? 'bad' : mics.some(m => !m.muted) ? 'ok' : 'warn', note: !sound ? 'كل الصوت مكتوم' : mics.some(m => !m.muted) ? 'الميكروفون مفتوح' : 'لا يوجد ميكروفون مفتوح' });
    out.push({ name: 'العنوان', level: st.title ? 'ok' : 'warn', note: st.title || 'لم يُكتب' });
    if (st.route === 'server') out.push({ name: 'الطريق', level: 'ok', note: 'إلى السيرفر، وهو يوزع على المنصات' });
    const n = new Set([...this.project.outs(), this.project.recorder()].map(o => `${o.height}:${o.kbps}`)).size, over = this.project.over();
    if (over.length) out.push({ name: 'الدقة', level: 'warn', note: `${over.map(p => p.name).join('، ')}: أعلى عرض 1080p` });
    if (t.length) out.push({ name: 'النت المطلوب', level: 'ok', note: `${Math.ceil(t.reduce((a, b) => a + b.kbps + 160, 0) * 1.3 / 1000)} ميجا رفع على الأقل` });
    if (n > 2) out.push({ name: 'حمل الجهاز', level: 'warn', note: `${n} جودات مختلفة في نفس الوقت، تحتاج كرت شاشة جيد` });
    let free = 0; try { fs.mkdirSync(this.videos, { recursive: true }); const f = fs.statfsSync(this.videos); free = f.bavail * f.bsize / 1e9; } catch {}
    out.push({ name: 'مساحة التسجيل', level: free > 10 ? 'ok' : 'warn', note: `${Math.floor(free)} غيغا` });
    return out;
  }
  goLive(again = false) {
    if (this.live) throw new Error('البث شغال');
    const bad = this.checks().find(c => c.level === 'bad'); if (bad && !again) throw new Error(`${bad.name}: ${bad.note}`);
    return this.run(async () => {
      this.live = { at: Date.now() }; this.targets = {}; const errs = [];
      for (const t of this.project.targets()) { this.targets[t.id] = { state: 'wait', why: '' }; try { await this.engine.call('go', t); } catch (e) { errs.push(e); this.targets[t.id] = { state: 'off', why: e.message }; this.note(`${this.name(t.id)}: ${e.message}`, true); } }
      if (errs.length && errs.length === Object.keys(this.targets).length) { this.live = null; this.status(); throw errs[0]; }
      this.note(again ? 'رجع البث بعد توقف المحرك' : 'بدأ البث'); if (this.wantRecord?.() ?? true) await this.startRecord().catch(e => this.note(e.message, true)); this.status(); return this.view();
    });
  }
  endLive() {
    return this.run(async () => { if (!this.live) return this.view(); const ids = Object.keys(this.targets); this.live = null; this.targets = {}; for (const id of ids) await this.engine.call('halt', { id }).catch(() => {}); if (this.recording) await this.engine.call('unrecord').catch(() => {}); this.note('انتهى البث'); this.status(); return this.view(); });
  }
  async startRecord() {
    if (this.recording) return; fs.mkdirSync(this.videos, { recursive: true });
    const d = new Date(), z = n => String(n).padStart(2, '0'), title = this.project.state.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().slice(0, 60);
    const f = path.join(this.videos, `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}${title ? ` ${title}` : ''}.mkv`);
    await this.engine.call('record', { path: f, ...this.project.recorder() }); this.recording = f; this.status();
  }
  record(on) { return this.run(async () => { if (on) await this.startRecord(); else if (this.recording) await this.engine.call('unrecord'); return this.view(); }); }
}
