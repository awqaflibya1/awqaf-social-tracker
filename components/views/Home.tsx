import { Icon } from '../Icon';
import { DeltaChip, SecTitle, Tile } from '../ui';
import { avgOf, DAY, fmt, hourLbl, libyaDate, PCLS, PLAT, reachOf, TICON, TYPE } from '@/lib/format';
import { series, stats } from '@/lib/stats';
import type { Account, DataResponse } from '@/lib/types';

// الرئيسية: إجمالي المتابعين، بطاقة لكل منصة، ومؤشرات آخر 7 أيام.
export function Home({ data, collected }: { data: DataResponse; collected: Account[] }) {
  const last = data.snapshots.at(-1);
  let total = 0, totalCount = 0;
  const tiles = collected.map(a => {
    const s = series(data, a.id), cur = s.at(-1)?.d, raw = last?.accounts?.[a.id];
    if (cur?.followers != null) { total += cur.followers; totalCount++; }
    const wk = s.find(x => +new Date(s.at(-1)!.date) - +new Date(x.date) <= 7 * DAY && x.d.followers != null)?.d.followers;
    const delta = cur?.followers != null && wk != null && s.length > 1 ? cur.followers - wk : null;
    const value = cur?.followers != null
      ? <>{fmt(cur.followers)}{cur.followersApprox && <small> تقريباً</small>}</>
      : <small>{raw?.skipped ? 'بانتظار الربط' : raw?.error ? 'تعذّرت القراءة' : 'يحتاج مفتاح API'}</small>;
    return <Tile key={a.id} icon={a.platform} cls={PCLS[a.platform]} label={`${PLAT[a.platform]} · المتابعون`} value={value} extra={<DeltaChip delta={delta} />} />;
  });

  const all = collected.map(a => ({ a, s: stats(data, a.id) }));
  const recentAll = all.flatMap(x => x.s.recent);
  const today = libyaDate(Date.now());
  const postsToday = all.reduce((n, x) => n + x.s.posts.filter(p => libyaDate(p.date!) === today).length, 0);
  const posts7 = all.reduce((n, x) => n + x.s.posts.filter(p => Date.now() - +new Date(p.date!) <= 7 * DAY).length, 0);
  const tg = all.find(x => x.a.id === 'tg-main')?.s;
  const avgRecent = recentAll.length ? Math.round(avgOf(recentAll.map(p => reachOf(p)!))!) : null;

  return (
    <>
      {!data.storage && <div className="banner"><Icon name="alert" /><div>الأرقام تُقرأ مباشرة الآن ولا يُحفظ تاريخها بعد، لذلك لا تظهر نسب النمو. ستظهر بعد تفعيل التخزين.</div></div>}
      <div className="hero">
        <div className="ic"><Icon name="users" /></div>
        <div>
          <div className="lbl">إجمالي المتابعين المرصودين</div>
          <div className="big">{fmt(total)}</div>
          <div className="sub">من {fmt(totalCount)} منصة تُقرأ أرقامها الآن</div>
        </div>
      </div>
      <SecTitle icon="grid">المنصات</SecTitle>
      <div className="tiles">{tiles}</div>
      <SecTitle icon="activity">مؤشرات آخر 7 أيام</SecTitle>
      <div className="tiles t4">
        <Tile icon="file" cls="blue" label="منشورات آخر 7 أيام" value={fmt(posts7)} />
        <Tile icon="calendar" cls="purple" label="منشورات اليوم" value={fmt(postsToday)} />
        <Tile icon="eye" label="متوسط المشاهدات للمنشور" value={fmt(avgRecent)} />
        <Tile icon="percent" cls="gold" label="نسبة الوصول في تيليجرام" value={tg?.avg && tg.followers ? (tg.avg / tg.followers * 100).toFixed(1) + '٪' : '—'} />
        <Tile icon="clock" cls="orange" label="أفضل ساعة للنشر" value={tg?.bestHour ? hourLbl(tg.bestHour[0]) : '—'} />
        <Tile icon={TICON[tg?.bestType?.[0] || ''] || 'star'} cls="gold" label="أفضل نوع محتوى" value={tg?.bestType ? TYPE[tg.bestType[0]] || tg.bestType[0] : '—'} />
      </div>
    </>
  );
}
