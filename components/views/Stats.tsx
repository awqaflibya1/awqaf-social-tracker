import { Icon } from '../Icon';
import { Bars, Tile } from '../ui';
import { avgOf, DAY, fmt, hourLbl, libyaDate, PCLS, PLAT, TICON, TYPE } from '@/lib/format';
import { stats } from '@/lib/stats';
import type { Account, DataResponse } from '@/lib/types';

// التحليل: تفاصيل منصة واحدة.
export function StatsView({ data, collected, current, setCurrent }: { data: DataResponse; collected: Account[]; current: string; setCurrent: (id: string) => void }) {
  const acc = data.accounts.find(a => a.id === current)!;
  const s = stats(data, current);
  const metric = acc.platform === 'facebook' ? 'التفاعل' : 'المشاهدات';
  const days = [...Array(14)].map((_, i) => libyaDate(Date.now() - (13 - i) * DAY));
  const perDay = days.map(d => ({ d, n: s.posts.filter(p => libyaDate(p.date!) === d).length }));
  const maxD = Math.max(1, ...perDay.map(x => x.n));
  const span = s.posts.length ? Math.max(1, (Date.now() - Math.min(...s.posts.map(p => +new Date(p.date!)))) / DAY) : null;
  const pct = s.avg && s.followers ? (s.avg / s.followers * 100).toFixed(1) + '٪' : '—';

  return (
    <>
      <div className="seg" id="seg">
        {collected.map(a => <button key={a.id} className={a.id === current ? 'on' : ''} onClick={() => setCurrent(a.id)}><Icon name={a.platform} />{PLAT[a.platform]}</button>)}
      </div>
      <div className="tiles t4">
        <Tile icon="users" cls={PCLS[acc.platform]} label="المتابعون" value={fmt(s.followers)} />
        <Tile icon="eye" label={`متوسط ${metric} للمنشور`} value={fmt(s.avg && Math.round(s.avg))} />
        <Tile icon="percent" cls="gold" label="نسبة الوصول إلى المتابعين" value={pct} />
        <Tile icon="activity" cls="blue" label="متوسط المنشورات يومياً" value={span ? (s.posts.length / span).toFixed(1) : '—'} />
      </div>
      <div className="card">
        <h3><span className="bubble"><Icon name="calendar" /></span>المنشورات يومياً · آخر 14 يوماً</h3>
        <div className="cols">
          {perDay.map(x => <div className="col" key={x.d}><em>{x.n || ''}</em><div className={`b ${x.n ? '' : 'zero'}`} style={{ height: `${(x.n / maxD * 100).toFixed(0)}%` }} /><span>{+x.d.slice(8)}</span></div>)}
        </div>
      </div>
      <div className="grid2">
        <div className="card"><h3><span className="bubble purple"><Icon name="layers" /></span>متوسط الوصول حسب نوع المحتوى</h3>
          <div className="bars"><Bars rows={Object.entries(s.byType).map(([k, v]) => ({ i: TICON[k], k: `${TYPE[k] || k} (${v.length})`, v: avgOf(v)! })).sort((a, b) => b.v - a.v)} /></div>
        </div>
        <div className="card"><h3><span className="bubble orange"><Icon name="clock" /></span>متوسط الوصول حسب ساعة النشر</h3>
          <div className="bars"><Bars rows={Object.keys(s.byHour).map(Number).sort((a, b) => a - b).map(h => ({ i: 'clock', k: `${hourLbl(h)} (${s.byHour[h].length})`, v: avgOf(s.byHour[h])! }))} /></div>
        </div>
      </div>
      <p className="note">محسوب من {fmt(s.withReach.length)} منشوراً مسجّلاً. الرقم بين القوسين هو عدد المنشورات.{acc.platform === 'facebook' && ' في فيسبوك نقيس مجموع التفاعلات والتعليقات والمشاركات.'}</p>
    </>
  );
}
