import { Icon } from '../Icon';
import { SecTitle } from '../ui';
import { PCLS, STATUS } from '@/lib/format';
import type { DataResponse } from '@/lib/types';

// سجل الحسابات: كل ما في lib/accounts.ts مع حالة الجمع.
export function Accounts({ data, onLogout }: { data: DataResponse; onLogout: () => void }) {
  const last = data.snapshots.at(-1);
  return (
    <>
      <SecTitle icon="list">سجل الحسابات</SecTitle>
      <div className="list">
        {data.accounts.map(a => {
          const st = last?.accounts?.[a.id];
          const [cIcon, cText] = !a.collect ? ['pen', 'متابعة يدوية'] : st?.error ? ['alert', 'تعذّرت القراءة'] : st?.skipped ? ['lock', 'بانتظار الربط'] : ['check', 'جمع تلقائي'];
          return (
            <a className="item" key={a.id} href={a.url} target="_blank" rel="noopener">
              <span className={`bubble ${PCLS[a.platform]}`}><Icon name={a.platform} /></span>
              <div className="body">
                <div className="ttl"><b>{a.name}</b></div>
                <div className="meta"><span className={`chip st-${a.status}`}>{STATUS[a.status]}</span><span className="chip"><Icon name={cIcon} />{cText}</span></div>
              </div>
              <div className="end"><Icon name="ext" /></div>
            </a>
          );
        })}
      </div>
      <button className="item" onClick={onLogout} style={{ border: 0, font: 'inherit', cursor: 'pointer', justifyContent: 'center', color: 'var(--down)' }}><Icon name="logout" />تسجيل الخروج</button>
    </>
  );
}
