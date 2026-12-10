import { Icon } from '../Icon';
import { Empty, SecTitle } from '../ui';
import { dateTime } from '@/lib/format';
import type { ChangeEntry } from '@/lib/types';

// سجل التعديلات: يُولَّد تلقائياً من رسائل الـ commit (public/changelog.json).
export function Updates({ changes }: { changes: ChangeEntry[] | null }) {
  return (
    <>
      <SecTitle icon="commit">آخر التحديثات على اللوحة</SecTitle>
      <div className="list">
        {changes?.length ? changes.map(c => (
          <div className="item" key={c.sha}>
            <span className="bubble blue"><Icon name="commit" /></span>
            <div className="body">
              <div className="ttl">{c.subject}</div>
              <div className="meta">
                <span className="chip"><Icon name="calendar" />{dateTime(c.date)}</span>
                <span className="chip"><Icon name="user" />{c.author}</span>
                <span className="chip"><Icon name="commit" />{c.sha}</span>
              </div>
            </div>
          </div>
        )) : <Empty>لا توجد تحديثات مسجّلة بعد.</Empty>}
      </div>
      <p className="note">يُحدَّث هذا القسم تلقائياً مع كل تعديل يُرفع إلى المستودع.</p>
    </>
  );
}
