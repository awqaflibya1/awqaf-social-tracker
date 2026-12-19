import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { makeCode, Project } from '../src/main/project.js';
import { defaults, GROUPS, KINDS, problem, toDb } from '../src/shared/kinds.js';

const box = { seal: s => Buffer.from(s).toString('base64'), open: s => Buffer.from(s, 'base64').toString() };
const make = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minbar-'))) => ({ dir, p: new Project(dir, box) });

test('كل نوع في النافذة معرّف، وقيمه الأولية صحيحة', () => {
  assert.deepEqual(GROUPS.flatMap(g => g[1]).sort(), Object.keys(KINDS).filter(k => !KINDS[k].hidden).sort());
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
test('الجودة: لكل منصة وللتسجيل اختيار مستقل', () => {
  const { dir, p } = make(); p.setPlatform('youtube', { key: 'a', on: true, size: '2160' }); p.setPlatform('facebook', { key: 'b', on: true, size: '720', kbps: 2500 });
  assert.deepEqual(p.targets().map(t => [t.id, t.height, t.kbps]), [['facebook', 720, 2500], ['youtube', 2160, 30000]]); assert.equal(p.uhd(), true);
  assert.deepEqual(p.recorder(), { height: 2160, kbps: 30000 }); p.setInfo({ rec: { size: '1080', kbps: 20000 } }); assert.deepEqual(p.recorder(), { height: 1080, kbps: 20000 });
  p.setInfo({ rec: { size: 'x', kbps: -1 } }); assert.equal(p.state.rec.size, '1080'); p.setPlatform('youtube', { size: '9', kbps: 9e9 }); assert.deepEqual([p.targets()[1].height, p.targets()[1].kbps], [2160, 80000]);
  p.setPlatform('facebook', { size: '2160' }); assert.deepEqual(p.over().map(x => x.id), ['facebook']);
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify({ quality: '720', platforms: [{ id: 'youtube', name: 'يوتيوب', server: 'rtmp://x', on: true }] })); const { p: q } = make(dir); assert.deepEqual([q.targets()[0].height, q.state.quality], [720, undefined]);
});
test('السيرفر: رمز الربط يوجه البث، وكلمة السر لا تظهر', () => {
  const { dir, p } = make(), k = 'ab'.repeat(16); assert.throws(() => p.setInfo({ route: 'server' }), /اربط/);
  for (const x of ['', 'bth1-zzz', makeCode({ h: 'a b', p: 9710, k, n: '' }), makeCode({ h: 'x', p: 80, k, n: '' }), makeCode({ h: 'x', p: 9710, k: 'x&mode=1', n: '' })]) assert.throws(() => p.setRelay(x), /رمز الربط/);
  p.setRelay(` ${makeCode({ h: '10.0.0.5', p: 9710, k, n: 'القناة 1' })} `); const [t] = p.targets(); assert.equal(p.targets().length, 1); assert.equal(t.id, 'relay'); assert.match(t.server, /^srt:\/\/10\.0\.0\.5:9710\?/); assert.equal(t.height, 1080);
  assert.ok(!fs.readFileSync(path.join(dir, 'project.json'), 'utf8').includes(k)); assert.ok(!JSON.stringify(p.view()).includes(k)); p.setInfo({ route: 'direct' }); assert.equal(p.targets().length, 0);
});
