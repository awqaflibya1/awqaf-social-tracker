import { Icon } from '../Icon';
import { Empty, SecTitle } from '../ui';
import { cleanText, DAY, fmt, hourLbl, libyaHour, PCLS, reachOf, TICON, TYPE } from '@/lib/format';
import { mergedPosts } from '@/lib/stats';
import type { Account, DataResponse } from '@/lib/types';

// أفضل 10 منشورات وصولاً في آخر 7 أيام عبر كل المنصات.
export function Posts({ data, collected }: { data: DataResponse; collected: Account[] }) {
  const top = collected
    .flatMap(a => mergedPosts(data, a.id).map(p => ({ ...p, plat: a.platform })))
    .filter(p => Date.now() - +new Date(p.date!) <= 7 * DAY && reachOf(p) != null)
    .sort((a, b) => reachOf(b)! - reachOf(a)!)
    .slice(0, 10);
  return (
    <>
      <SecTitle icon="award">أفضل 10 منشورات · آخر 7 أيام</SecTitle>
      <div className="list">
        {top.length ? top.map((p, i) => (
          <a className="item" key={`${p.plat}-${p.id}`} href={p.url} target="_blank" rel="noopener">
            <span className="rank">{i + 1}</span>
            <span className={`bubble ${PCLS[p.plat]}`}><Icon name={p.plat} /></span>
            <div className="body">
              <div className="ttl">{cleanText(p.text).slice(0, 140) || '(بدون نص)'}</div>
              <div className="meta">
                <span className="chip"><Icon name={TICON[p.type] || 'file'} />{TYPE[p.type] || p.type}</span>
                <span className="chip"><Icon name="calendar" />{new Date(p.date!).toLocaleDateString('ar-LY', { timeZone: 'Africa/Tripoli', day: 'numeric', month: 'short' })}</span>
                <span className="chip"><Icon name="clock" />{hourLbl(libyaHour(p.date!))}</span>
                {(p.likes ?? p.reactions) != null && <span className="chip"><Icon name="heart" />{fmt(p.likes ?? p.reactions)}</span>}
                {p.comments != null && <span className="chip"><Icon name="comment" />{fmt(p.comments)}</span>}
              </div>
            </div>
            <div className="end"><Icon name={p.views != null ? 'eye' : 'heart'} />{fmt(reachOf(p))}</div>
          </a>
        )) : <Empty />}
      </div>
      <p className="note">المنشورات الأحدث لم تأخذ وقتها الكامل بعد، فقارن بين منشورات متقاربة في العمر.</p>
    </>
  );
}
