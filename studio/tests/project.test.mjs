import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { Project } from '../src/main/project.js';
import { defaults, GROUPS, KINDS, problem, toDb } from '../src/shared/kinds.js';

const box = { seal: s => Buffer.from(s).toString('base64'), open: s => Buffer.from(s, 'base64').toString() };
const make = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minbar-'))) => ({ dir, p: new Project(dir, box) });

test('كل نوع في النافذة معرّف، وقيمه الأولية صحيحة', () => {
  assert.deepEqual(GROUPS.flatMap(g => g[1]).sort(), Object.keys(KINDS).sort());
  for (const k of Object.keys(KINDS)) { const miss = KINDS[k].fields.some(f => f.required); assert.equal(!!problem(k, { ...defaults(k), minutes: '5' }), miss, k); }
});
test('إضافة مصدر وحذفه', () => {
  const { p } = make();
  assert.throws(() => p.addSource({ kind: 'video', opts: {} }), /اختر الفيديو/);
  assert.throws(() => p.addSource({ kind: 'link', opts: { url: 'http://x' } }), /srt/);
  assert.throws(() => p.addSource({ kind: 'constructor', opts: {} }), /غير معروف/);
  const v = p.addSource({ kind: 'video', name: 'مقدمة', opts: { path: '/a.mp4' } });
  assert.equal(p.state.preview, v); assert.equal(p.state.program, 'wait');
  const m = p.addSource({ kind: 'mic', opts: {} }); assert.equal(p.source(m).muted, true); assert.equal(p.state.preview, v);
  assert.throws(() => p.setPreview(m), /صوت/);
  p.take(); assert.throws(() => p.removeSource(v), /الهواء/);
  p.take(); p.removeSource(v); assert.equal(p.state.preview, 'wait'); assert.throws(() => p.removeSource('wait'), /الهواء/);
});
test('الفقرات: التالية تخرج، والحذف لا يفسد الترتيب', () => {
  const { p } = make(); const a = p.addSource({ kind: 'image', opts: { path: '/a.png' } }), b = p.addSource({ kind: 'image', opts: { path: '/b.png' } });
  p.setRundown([{ source: 'wait', seconds: 60 }, { source: a, seconds: 10 }, { source: b, seconds: -5 }]);
  assert.equal(p.state.rundown[2].seconds, 0);
  p.next(); assert.deepEqual([p.state.program, p.state.preview], ['wait', a]);
  p.next(); p.next(); assert.throws(() => p.next(), /آخر فقرة/); assert.equal(p.state.program, b);
  p.removeSource(a); assert.equal(p.state.rundown[p.state.step].source, b);
});
test('الحفظ: يرجع كل شيء بعد الإغلاق، والمفتاح لا يُحفظ ظاهراً ولا يصل للواجهة', () => {
  const { dir, p } = make();
  assert.throws(() => p.setPlatform('youtube', { on: true }), /مفتاح/);
  p.setPlatform('youtube', { key: 'SECRET-KEY-1', on: true }); p.setInfo({ title: 'محاضرة', mode: 'simple' });
  const all = fs.readdirSync(dir).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join(); assert.ok(!all.includes('SECRET-KEY-1'));
  assert.ok(!JSON.stringify(p.view()).includes(box.seal('SECRET-KEY-1')));
  const { p: q } = make(dir); assert.equal(q.state.title, 'محاضرة'); assert.deepEqual(q.targets().map(t => t.key), ['SECRET-KEY-1']);
  fs.writeFileSync(path.join(dir, 'project.json'), '{تالف'); const { p: z } = make(dir); assert.equal(z.state.sources.length, 1); assert.ok(fs.readdirSync(dir).some(f => f.endsWith('.bad')));
});
test('الطبقات ومستوى الصوت', () => {
  const { p } = make();
  assert.throws(() => p.setLayer('lower', { on: true }), /اسم المتحدث/); p.setLayer('lower', { name: 'الشيخ', on: true }); assert.equal(p.state.layers.lower.on, true);
  assert.throws(() => p.setLayer('__proto__', { on: true }));
  assert.equal(toDb(75), 0); assert.equal(toDb(100), 10); assert.equal(toDb(0), -100); for (let i = 1; i <= 100; i++) assert.ok(toDb(i) >= toDb(i - 1));
});
