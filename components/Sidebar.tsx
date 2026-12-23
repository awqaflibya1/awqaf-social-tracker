'use client';
import { Icon } from './Icon';
import { useInstall } from './Install';
import { fmt, PCLS, PLAT } from '@/lib/format';
import { series } from '@/lib/stats';
import type { Account, DataResponse } from '@/lib/types';

export type View = 'home' | 'stats' | 'posts' | 'accounts' | 'updates' | 'settings' | 'schedule' | 'live' | 'tasks' | 'store' | 'staff';

// الأقسام على اليمين (شاشة كبيرة) أو شريط سفلي (جوال).
export function Sidebar({ data, collected, view, current, changes, go }: {
  data: DataResponse; collected: Account[]; view: View; current: string; changes: number | null;
  go: (v: View, id?: string) => void;
}) {
  const Btn = ({ v, icon, label, extra, cls = '', id }: { v: View; icon: string; label: string; extra?: React.ReactNode; cls?: string; id?: string }) => {
    const acc = id ? data.accounts.find(a => a.id === id) : undefined;
    const on = view === v && (!id || id === current);
    return (
      <button className={`${cls} ${on ? 'on' : ''}`} onClick={() => go(v, id)}>
        <span className={`pill ${acc ? PCLS[acc.platform] : ''}`}><Icon name={icon} /></span>
        <span>{label}</span>{extra}
      </button>
    );
  };
  const { canInstall, install } = useInstall();
  return (
    <nav className="side">
      <div className="grp">عام</div>
      <Btn v="home" icon="home" label="الرئيسية" />
      <Btn v="stats" icon="chart" label="التحليل" cls="mobile-only" />
      <Btn v="schedule" icon="send" label="جدولة النشر" />
      <Btn v="live" icon="live" label="البث المباشر" />
      <Btn v="tasks" icon="list" label="المهام" />
      <Btn v="store" icon="video" label="المخزن" />
      <Btn v="staff" icon="users" label="الموظفون" cls="plat" />
      <Btn v="posts" icon="award" label="أفضل المنشورات" />
      <Btn v="accounts" icon="list" label="سجل الحسابات" extra={<span className="cnt">{fmt(data.accounts.length)}</span>} />
      <Btn v="updates" icon="commit" label="التحديثات" extra={changes != null && <span className="cnt">{fmt(changes)}</span>} />
      <Btn v="settings" icon="gear" label="الإعدادات" extra={<span className="cnt"><Icon name="lock" /></span>} />
      <div className="grp">المنصات</div>
      {collected.map(a => {
        const f = series(data, a.id).at(-1)?.d.followers;
        return <Btn key={a.id} v="stats" icon={a.platform} label={PLAT[a.platform]} cls="plat" id={a.id} extra={<span className="cnt">{f != null ? fmt(f) : ''}</span>} />;
      })}
      {canInstall && <button className="plat" onClick={install}><span className="pill"><Icon name="download" /></span><span>تثبيت كتطبيق</span></button>}
    </nav>
  );
}
