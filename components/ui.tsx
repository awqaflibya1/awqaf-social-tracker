import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { fmt } from '@/lib/format';

// بطاقة مؤشر: أيقونة + عنوان + قيمة.
export function Tile({ icon, cls = '', label, value, extra }: { icon: string; cls?: string; label: string; value: ReactNode; extra?: ReactNode }) {
  return (
    <div className="tile">
      <div className="top"><span className={`bubble ${cls}`}><Icon name={icon} /></span>{extra}</div>
      <div className="lbl">{label}</div>
      <div className="val">{value}</div>
    </div>
  );
}

// شارة التغيّر (+/-) خلال 7 أيام.
export function DeltaChip({ delta }: { delta: number | null }) {
  if (delta == null) return null;
  const c = delta > 0 ? 'up' : delta < 0 ? 'down' : '';
  return <span className={`chip ${c}`}><Icon name={delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'} />{delta > 0 ? '+' : ''}{fmt(delta)}</span>;
}

export function Empty({ children = 'لا توجد بيانات بعد.' }: { children?: ReactNode }) {
  return <p className="empty"><Icon name="alert" />{children}</p>;
}

// أعمدة أفقية: متوسط الوصول لكل نوع أو ساعة.
export function Bars({ rows }: { rows: { i?: string; k: string; v: number }[] }) {
  if (!rows.length) return <Empty />;
  const max = Math.max(1, ...rows.map(r => r.v));
  return (
    <>
      {rows.map(r => (
        <div className="bar" key={r.k}>
          <span className="k">{r.i && <Icon name={r.i} />}{r.k}</span>
          <div className="track"><div className="fill" style={{ width: `${((r.v / max) * 100).toFixed(1)}%` }} /></div>
          <span className="n">{fmt(Math.round(r.v))}</span>
        </div>
      ))}
    </>
  );
}

export function SecTitle({ icon, children }: { icon: string; children: ReactNode }) {
  return <div className="sec-title"><Icon name={icon} />{children}</div>;
}
