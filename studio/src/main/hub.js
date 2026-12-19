// السيرفر: كل قناة تستقبل بثاً واحداً من الميدان (SRT مشفّر) ثم توزعه على منصاتها.
// القناة هي نفس Studio بمصدرين: البث القادم، وبطاقة انتظار تظهر إن انقطع. فإن ضعف نت الموقع لا ينقطع البث عند المشاهد.
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeCode } from './project.js';

const HOLD = 120, STEADY = 3; // ثوانٍ: كم ننتظر رجوع البث قبل الإنهاء، وكم يثبت قبل البدء
const MAX_CHANNELS = 8, FIRST_PORT = 9710;
const bad = t => { throw new Error(t); };
const lan = () => Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address || '127.0.0.1';

export class Hub {
  constructor({ dir, videos, makeStudio, seal, open, push }) {
    Object.assign(this, { dir, videos, makeStudio, seal, open, push, file: path.join(dir, 'server.json'), ch: new Map() });
    fs.mkdirSync(dir, { recursive: true });
    try { this.conf = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') fs.renameSync(this.file, `${this.file}.${Date.now()}.bad`); this.conf = { host: '', channels: [] }; }
  }
  save() { const t = `${this.file}.tmp`; fs.writeFileSync(t, JSON.stringify(this.conf, null, 1), { mode: 0o600 }); fs.renameSync(t, this.file); this.tell(); return true; }
  async start() { if (!this.conf.channels.length) this.create('القناة 1'); for (const c of this.conf.channels) this.run(c); this.timer = setInterval(() => this.tick(), 1000); this.tell(); }
  busy() { return [...this.ch.values()].some(c => c.s.live); }
  async stop() { clearInterval(this.timer); await Promise.all([...this.ch.values()].map(c => this.close(c))); }
  async close(c) { c.gone = true; await c.s.endLive().catch(() => {}); await c.s.engine.stop(); }

  create(name) {
    if (this.conf.channels.length >= MAX_CHANNELS) bad(`أقصى عدد ${MAX_CHANNELS} قنوات`);
    let port = FIRST_PORT; while (this.conf.channels.some(c => c.port === port)) port++;
    const c = { id: randomUUID().slice(0, 8), name: String(name || '').trim().slice(0, 60) || 'قناة', port, auto: true, record: true, pass: this.seal(randomBytes(16).toString('hex')) };
    this.conf.channels.push(c); return c;
  }
  run(conf) {
    const url = `srt://0.0.0.0:${conf.port}?mode=listener&latency=1000000&passphrase=${this.open(conf.pass)}`;
    const s = this.makeStudio(path.join(this.dir, conf.id), path.join(this.videos, conf.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim() || conf.id), () => url), c = { conf, s, w: 0, h: 0, up: 0, down: 0, held: false };
    const st = s.project.state; st.title ||= conf.name; st.layers.logo.on = false; // شعار الميدان موجود في الصورة أصلاً
    const wait = st.sources.find(x => x.id === 'wait'); if (wait) wait.opts.text = 'نعود بعد قليل';
    if (!st.sources.some(x => x.kind === 'feed')) s.project.addSource({ kind: 'feed', name: 'البث القادم', opts: {} });
    c.feed = st.sources.find(x => x.kind === 'feed').id; st.program = st.preview = 'wait'; s.project.save();
    s.wantRecord = () => conf.record;
    s.on('picture', p => { if (p.name === 'program') this.push('picture', { ...p, name: conf.id }); });
    s.on('note', n => this.push('note', { ...n, text: `${conf.name}: ${n.text}` }));
    for (const k of ['state', 'status']) s.on(k, () => this.tell());
    this.ch.set(conf.id, c); s.start().then(() => s.engine.call('view', { fps: 4 })).catch(e => s.note(e.message, true)); return c;
  }
  async tick() {
    for (const c of this.ch.values()) if (!c.busy && !c.gone && c.s.ready) { c.busy = true; this.look(c).catch(e => { if (!c.gone && c.said !== e.message) c.s.note(c.said = e.message, true); }).finally(() => { c.busy = false; }); }
    this.tell();
  }
  async look(c) {
    const { s } = c; c.stats = await s.engine.call('stats'); const f = c.stats.sizes.find(x => x.id === c.feed) || { w: 0, h: 0 }, on = f.w > 0, air = s.project.state.program === c.feed;
    c.w = f.w; c.h = f.h; if (on) { c.up++; c.down = 0; } else { c.down++; if (c.down > 10) c.held = false; c.up = 0; }
    if (on && !air) { s.project.setPreview(c.feed); await s.do('take', 'fade'); c.said = ''; if (s.live) s.note('رجع البث من الموقع'); }
    if (!on && air) { s.project.setPreview('wait'); await s.do('take', 'fade'); if (s.live) s.note('انقطع البث من الموقع. تظهر بطاقة «نعود بعد قليل»', true); }
    if (on && c.conf.auto && !c.held && !s.live && c.up >= STEADY && s.project.targets().length) await s.goLive().catch(e => { c.held = true; throw e; });
    if (!on && s.live && c.down >= HOLD) { s.note('لم يرجع البث من الموقع، فأُنهي'); await s.endLive(); }
  }
  get(id) { return this.ch.get(id) || bad('القناة غير موجودة'); }
  // بلا كلمات سر: رمز الربط يُطلب وحده عند الضغط على «نسخ».
  view() {
    return { host: this.conf.host, lan: lan(), channels: [...this.ch.values()].map(c => { const p = c.s.project.view(); return { id: c.conf.id, name: c.conf.name, port: c.conf.port, auto: c.conf.auto, record: c.conf.record, uhd: p.uhd, rec: p.rec, platforms: p.platforms, ...c.s.view(), w: c.w, h: c.h, down: c.down, hold: HOLD, stats: c.stats && { cpu: c.stats.cpu, fps: c.stats.fps, encoder: c.stats.encoder, coders: c.stats.coders } }; }) };
  }
  code(id) { const c = this.get(id).conf; return makeCode({ h: this.conf.host || lan(), p: c.port, k: this.open(c.pass), n: c.name }); } // يُنسخ من العملية الرئيسية، ولا يصل إلى الواجهة
  tell() { this.push('hub', this.view()); }
  api() {
    const done = r => { this.tell(); return r ?? true; };
    return {
      hub: () => this.view(),
      putImage: (id, n, b) => this.get(id).s.putImage(n, b),
      addChannel: name => { const c = this.create(name); this.run(c); return this.save(); },
      setChannel: (id, v) => { const c = this.get(id); if (v.name !== undefined) c.conf.name = String(v.name).trim().slice(0, 60) || c.conf.name; for (const k of ['auto', 'record']) if (v[k] !== undefined) c.conf[k] = !!v[k]; return this.save(); },
      removeChannel: async id => { const c = this.get(id); if (c.s.live) bad('القناة تبث الآن. أوقفها أولاً'); if (this.ch.size === 1) bad('لا تُحذف آخر قناة'); await this.close(c); this.ch.delete(id); this.conf.channels = this.conf.channels.filter(x => x !== c.conf); return this.save(); },
      setHost: h => { h = String(h).trim(); if (h && !/^[\w.-]{1,200}$/.test(h)) bad('العنوان غير صحيح. اكتب اسم الموقع أو رقم IP فقط'); this.conf.host = h; return this.save(); },
      setPlatform: (id, p, v) => this.get(id).s.do('setPlatform', p, v).then(done),
      setRec: (id, v) => this.get(id).s.do('setInfo', { rec: v }).then(done),
      goLive: id => { const c = this.get(id); if (!c.w) bad('لم يصل بث من الموقع بعد'); c.held = false; return c.s.goLive().then(() => done()); },
      endLive: id => { const c = this.get(id); c.held = true; return c.s.endLive().then(() => done()); }, // held: لا يبدأ وحده من جديد قبل أن ينقطع البث القادم
    };
  }
}
