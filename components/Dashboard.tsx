'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './Icon';
import { Login } from './Login';
import { BrandLogo, DEFAULT_BRAND, useBrandHead, type BrandInfo } from './Brand';
import { Sidebar, type View } from './Sidebar';
import { Home, totalFollowers } from './views/Home';
import { StatsView } from './views/Stats';
import { Posts } from './views/Posts';
import { Accounts } from './views/Accounts';
import { Updates } from './views/Updates';
import { Settings } from './views/Settings';
import { Schedule } from './views/Schedule';
import { Live } from './views/Live';
import { Tasks } from './work/Tasks';
import { Store } from './work/Store';
import { Staff } from './work/Staff';
import { dateTime, fmt, PCLS, PLAT } from '@/lib/format';
import type { ChangeEntry, DataResponse } from '@/lib/types';

// [أيقونة، العنوان، الوصف] لكل قسم.
const SECTIONS: Record<Exclude<View, 'stats'>, [string, string, string]> = {
  home: ['home', 'الرئيسية', 'نظرة عامة على كل المنصات'],
  schedule: ['send', 'جدولة النشر', 'تليجرام وفيسبوك ويوتيوب وإنستغرام وX · للأدمن فقط'],
  live: ['live', 'البث المباشر', 'يوتيوب وفيسبوك معاً من OBS · للأدمن فقط'],
  tasks: ['list', 'المهام', 'الفرق والمواعيد والمعدات لكل مهمة'],
  store: ['video', 'المخزن', 'مكان كل معدة، والتسليم والإرجاع وسجل الأضرار'],
  staff: ['users', 'الموظفون', 'الحسابات والصلاحيات · للمدير فقط'],
  posts: ['award', 'أفضل المنشورات', 'الأعلى وصولاً خلال آخر 7 أيام'],
  accounts: ['list', 'سجل الحسابات', 'الحسابات الرسمية والفروع'],
  updates: ['commit', 'التحديثات', 'سجل التعديلات على اللوحة'],
  settings: ['gear', 'الإعدادات', 'الهوية ومفاتيح الربط · للأدمن فقط'],
};
const KEY = 'awqafKey';

export function Dashboard() {
  const [state, setState] = useState<'loading' | 'login' | 'app'>('loading');
  const [err, setErr] = useState('');
  const [data, setData] = useState<DataResponse | null>(null);
  const [changes, setChanges] = useState<ChangeEntry[] | null>(null);
  const [view, setView] = useState<View>('home');
  const [current, setCurrent] = useState('tg-main');
  const [spinning, setSpinning] = useState(false);
  const [brand, setBrand] = useState<BrandInfo>(DEFAULT_BRAND);
  useBrandHead(brand);
  useEffect(() => { fetch('/api/branding', { cache: 'no-store' }).then(r => r.json()).then(setBrand).catch(() => {}); }, []);

  const load = useCallback(async () => {
    const key = localStorage.getItem(KEY);
    if (!key) return setState('login');
    setSpinning(true);
    try {
      const r = await fetch('/api/data', { headers: { 'x-access-key': key } });
      if (r.status === 401) { localStorage.removeItem(KEY); setErr('المفتاح غير صحيح'); return setState('login'); }
      setData(await r.json());
      try { setChanges((await (await fetch('/changelog.json', { cache: 'no-store' })).json()).entries); } catch { setChanges([]); }
      setState('app');
    } finally { setSpinning(false); }
  }, []);

  useEffect(() => {
    // رابط دخول مباشر: /#k=المفتاح
    if (location.hash.startsWith('#k=')) { localStorage.setItem(KEY, decodeURIComponent(location.hash.slice(3))); history.replaceState(null, '', location.pathname); }
    load();
  }, [load]);

  const go = (v: View, id?: string) => { setView(v); if (id) setCurrent(id); scrollTo({ top: 0, behavior: 'smooth' }); };

  if (state === 'loading') return null;
  if (state === 'login' || !data) return <Login brand={brand} error={err} onSubmit={k => { localStorage.setItem(KEY, k); setErr(''); load(); }} />;

  const collected = data.accounts.filter(a => a.collect);
  const last = data.snapshots.at(-1);
  const totals = totalFollowers(data, collected);
  const acc = data.accounts.find(a => a.id === current);
  const head = view === 'stats' && acc
    ? <><span className={`bubble ${PCLS[acc.platform]}`}><Icon name={acc.platform} /></span><div><h2>{PLAT[acc.platform]}</h2><small>{acc.handle} · {acc.name}</small></div></>
    : (() => { const [i, t, d] = SECTIONS[view as Exclude<View, 'stats'>]; return <><span className="bubble"><Icon name={i} /></span><div><h2>{t}</h2><small>{d}</small></div></>; })();

  return (
    <div id="app">
      <header className="appbar">
        <BrandLogo brand={brand} onDark />
        <div className="t"><h1>{brand.name}</h1><small>{last ? `آخر تحديث ${dateTime(last.collectedAt)}` : 'لم تُجمع بيانات بعد'}</small></div>
        <div className="totalchip" title={`إجمالي المتابعين المرصودين، من ${fmt(totals.count)} منصة تُقرأ أرقامها الآن`}>
          <Icon name="users" /><b>{fmt(totals.total)}</b><span>متابع</span>
        </div>
        <button className={`iconbtn ${spinning ? 'spin' : ''}`} title="تحديث" onClick={load}><Icon name="refresh" /></button>
      </header>
      <div className="layout">
        <Sidebar data={data} collected={collected} view={view} current={current} changes={changes?.length ?? null} go={go} />
        <div className="wrap">
          <div className="panel-head">{head}</div>
          <section className="view on">
            {view === 'home' && <Home data={data} collected={collected} />}
            {view === 'stats' && <StatsView data={data} collected={collected} current={current} setCurrent={setCurrent} />}
            {view === 'schedule' && <Schedule />}
            {view === 'live' && <Live />}
            {view === 'tasks' && <Tasks />}
            {view === 'store' && <Store />}
            {view === 'staff' && <Staff />}
            {view === 'posts' && <Posts data={data} collected={collected} />}
            {view === 'accounts' && <Accounts data={data} onLogout={() => { localStorage.removeItem(KEY); setState('login'); }} />}
            {view === 'updates' && <Updates changes={changes} />}
            {view === 'settings' && <Settings brand={brand} onBrand={setBrand} />}
          </section>
        </div>
      </div>
    </div>
  );
}
