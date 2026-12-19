// يشغّل محرك البث (engine/) كعملية تابعة ويتخاطب معه عبر stdin/stdout. الصيغة موثقة في أعلى engine.cpp.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import path from 'node:path';

export class Engine extends EventEmitter {
  constructor({ exe, log = () => {} }) { super(); Object.assign(this, { exe, log, wait: new Map(), n: 0, buf: [], size: 0, alive: false }); }

  async start(opts) {
    this.quitting = false; this.buf = []; this.size = 0;
    const p = this.proc = spawn(this.exe, [], { cwd: path.dirname(this.exe), windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.alive = true;
    p.stdout.on('data', d => this.feed(d));
    p.stderr.setEncoding('utf8').on('data', t => this.log(t));
    p.stdin.on('error', () => {});
    const end = why => { if (!this.alive || this.proc !== p) return; this.alive = false; for (const w of this.wait.values()) w.no(new Error('توقف محرك البث')); this.wait.clear(); if (!this.quitting) this.emit('lost', why); };
    p.on('error', e => end(e.message)); p.on('exit', (code, sig) => end(`exit ${code ?? sig}`));
    await this.call('boot', opts, 60000);
  }

  feed(d) {
    this.buf.push(d); this.size += d.length;
    while (this.size >= 4) {
      if (this.buf[0].length < 4) this.buf = [Buffer.concat(this.buf)];
      const need = this.buf[0].readUInt32LE(0) + 4;
      if (this.size < need) return;
      const all = this.buf.length > 1 ? Buffer.concat(this.buf) : this.buf[0], body = all.subarray(5, need);
      this.buf = all.length > need ? [all.subarray(need)] : []; this.size = all.length - need;
      if (all[4] === 1) this.json(JSON.parse(body.toString())); else this.picture(body);
    }
  }
  json(m) {
    if (m.event) return this.emit(m.event, m);
    const w = this.wait.get(m.n); if (!w) return;
    this.wait.delete(m.n); clearTimeout(w.t); if (m.ok) w.ok(m); else w.no(new Error(m.error));
  }
  picture(b) { const k = b[0] + 1; this.emit('picture', { name: b.toString('utf8', 1, k), w: b.readUInt16LE(k), h: b.readUInt16LE(k + 2), data: b.subarray(k + 4) }); }

  call(cmd, args = {}, ms = 15000) {
    if (!this.alive) return Promise.reject(new Error('محرك البث متوقف'));
    const n = ++this.n;
    return new Promise((ok, no) => { const t = setTimeout(() => { this.wait.delete(n); no(new Error('تأخر محرك البث')); }, ms); this.wait.set(n, { ok, no, t }); this.proc.stdin.write(`${JSON.stringify({ ...args, n, do: cmd })}\n`); });
  }
  async stop() {
    if (!this.alive) return; this.quitting = true; const p = this.proc, gone = new Promise(r => p.once('exit', r));
    p.stdin.end(); const t = setTimeout(() => p.kill('SIGKILL'), 12000); await gone; clearTimeout(t);
  }
}
