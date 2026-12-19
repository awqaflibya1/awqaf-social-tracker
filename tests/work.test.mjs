// اختبار المهام والمخزن على لوحة شغالة وقاعدة بيانات فارغة مخصصة للاختبار (لا تشغّله على القاعدة الحقيقية):
//   createdb awqaf_test
//   DATABASE_URL=postgres://localhost/awqaf_test ADMIN_KEY=test npm run start
//   TEST_URL=http://localhost:3000 ADMIN_KEY=test npm test
import test from 'node:test';
import assert from 'node:assert/strict';

const URL_ = process.env.TEST_URL || 'http://localhost:3000';
const day = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Tripoli' });
const client = () => {
  let cookie = '';
  const f = async (path, body, headers = {}) => {
    const r = await fetch(URL_ + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie, ...headers }, body: body && JSON.stringify(body) });
    const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0];
    return { status: r.status, ...(await r.json()) };
  };
  return f;
};
const good = r => { assert.equal(r.status, 200, r.error); return r; };
const bad = (r, status, re) => { assert.equal(r.status, status, JSON.stringify(r)); if (re) assert.match(r.error, re); };

const boss = client(), keeper = client(), ahmed = client(), sara = client();
const id = {}, item = {};
let t1, t2;

test('أول مدير ثم حسابات الموظفين', async () => {
  bad(await boss('/api/tasks'), 401);
  bad(await boss('/api/session', { action: 'setup', username: 'boss', name: 'المدير', password: 'password1' }), 401);
  good(await boss('/api/session', { action: 'setup', username: 'boss', name: 'المدير', password: 'password1' }, { 'x-admin-key': process.env.ADMIN_KEY }));
  bad(await client()('/api/session', { action: 'setup', username: 'boss2', name: 'x', password: 'password1' }, { 'x-admin-key': process.env.ADMIN_KEY }), 409);
  for (const [f, username, name, perms] of [[keeper, 'keeper', 'أمين المخزن', ['store']], [ahmed, 'ahmed', 'أحمد', []], [sara, 'sara', 'سارة', []]]) {
    const { password } = good(await boss('/api/users', { action: 'create', username, name, perms }));
    good(await f('/api/session', { action: 'login', username, password }));
    bad(await f('/api/tasks'), 403, /كلمة السر/);
    good(await f('/api/session', { action: 'password', old: password, password: 'newpass-123' }));
  }
  for (const u of good(await boss('/api/users')).users) id[u.username] = u.id;
  assert.equal((await ahmed('/api/users')).users.length, 0);
  bad(await ahmed('/api/users', { action: 'create', username: 'hack', name: 'x', perms: ['admin'] }), 403);
  bad(await boss('/api/users', { action: 'update', id: id.boss, name: 'المدير', perms: [] }), 409, /مدير واحد/);
  bad(await boss('/api/tasks', { action: 'x' }, { origin: 'https://evil.example' }), 403);
});

test('المهام: التحقق من الفريق والتواريخ', async () => {
  const base = { action: 'create', title: 'توثيق الزنتان', kind: 'single', place: 'الزنتان', starts_on: day(0), ends_on: day(2), gear_due: day(3), members: [{ user_id: id.ahmed }] };
  bad(await ahmed('/api/tasks', base), 403);
  bad(await boss('/api/tasks', { ...base, gear_due: day(1) }), 400);
  bad(await boss('/api/tasks', { ...base, starts_on: '2026-02-31' }), 400);
  bad(await boss('/api/tasks', { ...base, kind: 'team', members: [{ user_id: id.ahmed, roles: ['photo'] }] }), 400, /مسؤول المعدات/);
  t1 = good(await boss('/api/tasks', base)).id;
  const r = good(await boss('/api/tasks', { ...base, title: 'ليبيا المحلية', kind: 'team', starts_on: day(2), ends_on: day(5), gear_due: day(6), members: [{ user_id: id.ahmed, roles: ['photo'] }, { user_id: id.sara, roles: ['gear', 'archive'] }] }));
  t2 = r.id; assert.match(r.warnings[0], /أحمد/);
  assert.equal((await ahmed('/api/tasks')).tasks.length, 2);
  assert.equal((await sara('/api/tasks')).tasks.length, 1);
});

test('المخزن: الحجز والخروج ومنع التعارض', async () => {
  for (const code of ['CAM-03', 'CAM-05', 'MIC-01']) item[code] = good(await keeper('/api/store', { action: 'item', code, name: code, category: 'تصوير' })).id;
  bad(await keeper('/api/store', { action: 'item', code: 'CAM-03', name: 'x' }), 409);
  good(await sara('/api/store', { action: 'book', task_id: t2, items: [item['CAM-05']] }));
  bad(await ahmed('/api/store', { action: 'book', task_id: t2, items: [item['MIC-01']] }), 403);
  bad(await ahmed('/api/store', { action: 'checkout', task_id: t1, items: [item['CAM-03']] }), 403);
  bad(await keeper('/api/store', { action: 'checkout', task_id: t1, items: [item['CAM-03'], item['CAM-05']] }), 409, /محجوزة/);
  // فشل قطعة واحدة يلغي العملية كلها.
  assert.equal((await keeper('/api/store')).items.filter(i => i.loan_id).length, 0);
  good(await keeper('/api/store', { action: 'checkout', task_id: t1, items: [item['CAM-03'], item['MIC-01']] }));
  bad(await keeper('/api/store', { action: 'checkout', task_id: t2, items: [item['CAM-03']] }), 409, /عند أحمد/);
  const cam = (await sara('/api/store')).items.find(i => i.code === 'CAM-03');
  assert.deepEqual([cam.holder, cam.task, cam.place, cam.due_on], ['أحمد', 'توثيق الزنتان', 'الزنتان', day(3)]);
  const mine = (await ahmed('/api/store')).mine; assert.equal(mine.length, 2);
  assert.equal(good(await sara('/api/store', { action: 'received', loans: mine.map(m => m.loan_id) })).count, 0);
  assert.equal(good(await ahmed('/api/store', { action: 'received', loans: mine.map(m => m.loan_id) })).count, 2);
});

test('خروج متزامن لنفس المعدة: واحد فقط ينجح', async () => {
  const x = good(await keeper('/api/store', { action: 'item', code: 'LENS-9', name: 'عدسة' })).id;
  const r = await Promise.all([t1, t2, t1, t2].map(task_id => keeper('/api/store', { action: 'checkout', task_id, items: [x] })));
  assert.equal(r.filter(y => y.status === 200).length, 1);
  const l = (await keeper('/api/store')).items.find(i => i.id === x).loan_id;
  good(await keeper('/api/store', { action: 'return', loan_id: l, condition: 'ok' }));
});

test('الإرجاع: الحالة إجبارية والضرر يُسجل بالتاريخ والمهمة والشخص', async () => {
  const mine = (await ahmed('/api/store')).mine, cam = mine.find(m => m.code === 'CAM-03').loan_id, mic = mine.find(m => m.code === 'MIC-01').loan_id;
  bad(await ahmed('/api/store', { action: 'return', loan_id: cam, condition: 'ok' }), 403);
  bad(await keeper('/api/store', { action: 'return', loan_id: cam }), 400, /حالة المعدة/);
  bad(await keeper('/api/store', { action: 'return', loan_id: cam, condition: 'damaged', kind: 'repair', note: ' ' }), 400, /الضرر/);
  bad(await boss('/api/tasks', { action: 'close', id: t1 }), 409, /لم ترجع/);
  good(await keeper('/api/store', { action: 'return', loan_id: cam, condition: 'damaged', kind: 'repair', note: 'خدش في العدسة' }));
  bad(await keeper('/api/store', { action: 'return', loan_id: cam, condition: 'ok' }), 409);
  good(await keeper('/api/store', { action: 'return', loan_id: mic, condition: 'ok' }));
  const h = good(await keeper(`/api/store?item=${item['CAM-03']}`));
  const d = h.damages[0];
  assert.deepEqual([d.holder, d.task, d.recorded_by, d.description], ['أحمد', 'توثيق الزنتان', 'أمين المخزن', 'خدش في العدسة']);
  assert.ok(Math.abs(Date.now() - Date.parse(d.recorded_at)) < 60_000);
  bad(await ahmed(`/api/store?item=${item['CAM-03']}`), 403);
  bad(await keeper('/api/store', { action: 'checkout', task_id: t1, items: [item['CAM-03']] }), 409, /الصيانة/);
  bad(await sara('/api/store', { action: 'comment', id: d.id, text: 'x' }), 403);
  good(await ahmed('/api/store', { action: 'comment', id: d.id, text: 'سقطت من الحامل' }));
  good(await keeper('/api/store', { action: 'repaired', id: item['CAM-03'], note: 'تغيير العدسة' }));
  const after = (await keeper(`/api/store?item=${item['CAM-03']}`)).damages;
  assert.equal(after.length, 1); assert.equal(after[0].resolved_note, 'تغيير العدسة');
});

test('قائمة ما قبل الخروج: البنود والصلاحية والبث', async () => {
  const get = async (f, t) => (await f('/api/tasks')).tasks.find(x => x.id === t).checks;
  const c = await get(ahmed, t1); assert.equal(c.length, 6); assert.ok(c.every(x => !x.live && !x.by));
  bad(await sara('/api/tasks', { action: 'check', id: t1, item_id: c[0].id, done: true }), 403);
  good(await ahmed('/api/tasks', { action: 'check', id: t1, item_id: c[0].id, done: true }));
  good(await boss('/api/tasks', { action: 'check', id: t1, item_id: c[0].id, done: true })); // لا يغيّر اسم من أشّر أولاً
  assert.equal((await get(boss, t1))[0].by, 'أحمد');
  good(await ahmed('/api/tasks', { action: 'check', id: t1, item_id: c[0].id, done: false }));
  assert.equal((await get(boss, t1))[0].by, null);
  bad(await ahmed('/api/tasks', { action: 'item_add', label: 'x' }), 403);
  good(await boss('/api/tasks', { action: 'item_add', label: 'تصريح الدخول' }));
  bad(await boss('/api/tasks', { action: 'item_add', label: 'تصريح الدخول' }), 409);
  const added = (await get(ahmed, t1)).find(x => x.label === 'تصريح الدخول');
  good(await ahmed('/api/tasks', { action: 'check', id: t1, item_id: added.id, done: true }));
  good(await boss('/api/tasks', { action: 'item_off', id: added.id }));
  assert.ok((await get(ahmed, t1)).some(x => x.id === added.id)); // ما أُشّر يبقى في المهمة
  assert.ok(!(await get(sara, t2)).some(x => x.id === added.id));
  const live = good(await boss('/api/tasks', { action: 'create', title: 'بث', kind: 'single', starts_on: day(20), ends_on: day(20), gear_due: day(20), members: [{ user_id: id.sara, roles: ['live'] }] })).id;
  assert.equal((await get(sara, live)).filter(x => x.live).length, 3);
  good(await boss('/api/tasks', { action: 'cancel', id: live }));
  bad(await boss('/api/tasks', { action: 'check', id: live, item_id: c[0].id, done: true }), 409);
});

test('جاهزية الفريق: المشغول وغير المتوفر', async () => {
  const at = async (a, b = a) => Object.fromEntries(good(await boss(`/api/team?from=${day(a)}&to=${day(b)}`)).people.map(p => [p.name, p]));
  bad(await ahmed('/api/team'), 403);
  bad(await boss(`/api/team?from=${day(3)}&to=${day(1)}`), 400);
  let p = await at(1); assert.equal(p['أحمد'].tasks.length, 1); assert.equal(p['سارة'].tasks.length, 0);
  p = await at(1, 3); assert.equal(p['أحمد'].tasks.length, 2); assert.equal(p['سارة'].tasks.length, 1);
  assert.equal((await at(6))['أحمد'].tasks.length, 0);
  bad(await ahmed('/api/team', { action: 'away', user_id: id.ahmed, from: day(10), to: day(12) }), 403);
  good(await boss('/api/team', { action: 'away', user_id: id.ahmed, from: day(10), to: day(12) }));
  bad(await boss('/api/team', { action: 'away', user_id: id.ahmed, from: day(12), to: day(14) }), 409);
  assert.match(good(await boss('/api/team', { action: 'away', user_id: id.sara, from: day(4), to: day(4) })).warnings[0], /ليبيا المحلية/);
  const r = good(await boss('/api/tasks', { action: 'create', title: 'تجربة', kind: 'single', starts_on: day(12), ends_on: day(13), gear_due: day(13), members: [{ user_id: id.ahmed }] }));
  assert.match(r.warnings[0], /أحمد غير متوفر/);
  good(await boss('/api/tasks', { action: 'cancel', id: r.id }));
  const w = (await at(11))['أحمد']; assert.equal(w.away.length, 1); assert.equal(w.tasks.length, 0);
  good(await boss('/api/team', { action: 'back', id: w.away[0].id }));
  assert.equal((await at(11))['أحمد'].away.length, 0);
});

test('المواد والأذونات: دخول وصرف وجرد وترقيم', async () => {
  const st = (f, b) => f('/api/store', b), sup = async n => (await st(keeper)).supplies.find(x => x.name === n);
  const rec = { action: 'receive', source: 'شركة التوريد', ref: 'F-12', lines: [{ type: 'item', code: 'TRI-01', name: 'حامل', category: 'حوامل' }, { type: 'supply', name: 'بطارية AA', qty: 20, unit: 'حبة' }] };
  bad(await st(ahmed, rec), 403);
  bad(await st(keeper, { ...rec, source: '' }), 400, /مصدر/);
  // رقم مكرر في بند يلغي الإذن كله، ومعه المواد.
  bad(await st(keeper, { ...rec, lines: [rec.lines[1], { type: 'item', code: 'CAM-03', name: 'x' }] }), 409);
  assert.equal(await sup('بطارية AA'), undefined);
  const v = good(await st(keeper, rec)).voucher;
  good(await st(keeper, { ...rec, lines: [{ type: 'supply', name: 'بطارية AA', qty: 5 }] }));
  const b = await sup('بطارية AA'); assert.deepEqual([b.qty, b.unit], [25, 'حبة']);
  const doc = good(await keeper(`/api/store?voucher=${v}`)); assert.equal(doc.kind, 'in'); assert.equal(doc.seq, 1); assert.equal(doc.data.lines.length, 2);
  bad(await ahmed(`/api/store?voucher=${v}`), 404);
  const issue = (qty, f = keeper) => st(f, { action: 'issue', user_id: id.ahmed, task_id: t1, lines: [{ supply_id: b.id, qty }] });
  bad(await issue(5, ahmed), 403); bad(await issue(26), 409, /25/); bad(await issue(1.5), 400); bad(await issue(-3), 400);
  // صرف متزامن: لا ينزل الرصيد تحت الصفر، والأرقام لا تتكرر.
  const r = await Promise.all([10, 10, 10].map(n => issue(n)));
  assert.equal(r.filter(x => x.status === 200).length, 2); assert.equal((await sup('بطارية AA')).qty, 5);
  const nos = (await st(keeper)).vouchers.filter(x => x.kind === 'issue').map(x => x.seq).sort(); assert.deepEqual(nos, [1, 2]);
  bad(await st(keeper, { action: 'count', id: b.id, qty: 4, note: '' }), 400, /سبب/);
  good(await st(keeper, { action: 'count', id: b.id, qty: 4, note: 'واحدة تالفة' }));
  const m = good(await keeper(`/api/store?supply=${b.id}`)).moves; assert.equal(m.reduce((a, x) => a + x.delta, 0), 4); assert.equal(m[0].left_qty, 4);
  bad(await ahmed(`/api/store?supply=${b.id}`), 403);
});

test('أوراق المهمة: طلب الخروج وإذن الخروج ومحضر الإرجاع', async () => {
  const paper = (f, kind, task_id) => f('/api/store', { action: 'paper', kind, task_id });
  bad(await paper(ahmed, 'request', t2), 403); // مسؤولة المعدات في هذه المهمة سارة
  const v = good(await paper(sara, 'request', t2)).voucher;
  const d = good(await ahmed(`/api/store?voucher=${v}`)); // أحمد عضو في المهمة
  assert.deepEqual([d.data.task, d.data.person, d.data.lines[0].code], ['ليبيا المحلية', 'سارة', 'CAM-05']);
  const back = good(await boss(`/api/store?voucher=${good(await paper(boss, 'return', t1)).voucher}`)).data.lines.find(l => l.code === 'CAM-03');
  assert.equal(back.condition, 'damaged'); assert.equal(back.note, 'خدش في العدسة');
  assert.ok((await keeper('/api/store')).vouchers.some(x => x.kind === 'out' && x.n === 2));
  const t = good(await boss('/api/tasks', { action: 'create', title: 'بلا معدات', kind: 'single', starts_on: day(30), ends_on: day(30), gear_due: day(30), members: [{ user_id: id.sara }] })).id;
  bad(await paper(boss, 'request', t), 409, /احجز/); bad(await paper(boss, 'return', t), 409);
  good(await boss('/api/tasks', { action: 'cancel', id: t }));
});

test('إغلاق المهمة يحتاج المعدات والأرشيف', async () => {
  bad(await boss('/api/tasks', { action: 'close', id: t1 }), 409, /الأرشفة/);
  bad(await sara('/api/tasks', { action: 'archive_ok', id: t1 }), 403);
  good(await ahmed('/api/tasks', { action: 'archive_ok', id: t1 }));
  good(await boss('/api/tasks', { action: 'close', id: t1 }));
  bad(await keeper('/api/store', { action: 'checkout', task_id: t1, items: [item['CAM-03']] }), 409, /مغلقة/);
});

test('القفل بعد محاولات خاطئة', async () => {
  const x = client();
  for (let i = 0; i < 5; i++) bad(await x('/api/session', { action: 'login', username: 'sara', password: 'wrong' }), 401);
  bad(await x('/api/session', { action: 'login', username: 'sara', password: 'newpass-123' }), 429);
  good(await boss('/api/users', { action: 'update', id: id.sara, name: 'سارة', perms: [], active: false }));
  bad(await sara('/api/tasks'), 401);
});
