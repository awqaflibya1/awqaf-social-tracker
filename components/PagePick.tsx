'use client';
import { Icon } from './Icon';
import type { FbPage } from '@/lib/types';

// اختيار صفحات فيسبوك: قائمة منسدلة بكل الصفحات، وكل صفحة تُختار تُضاف كشارة يمكن إزالتها.
// يُستعمل في جدولة النشر وفي «إعادة نشر» منشور صفحة الأوقاف.
export function PagePick({ pages, sel, setSel, main, label, icon = 'facebook', noun = 'صفحة', all = 'كل الصفحات' }: { pages: FbPage[]; sel: string[]; setSel: (v: string[]) => void; main?: string | null; label: string; icon?: string; noun?: string; all?: string }) {
  const name = (id: string) => pages.find(p => p.id === id)?.name || id;
  const rest = pages.filter(p => !sel.includes(p.id));
  return (
    <div className="pg-pick">
      <div className="lbl2">{label} <small>({sel.length} من {pages.length})</small></div>
      <div className="field"><Icon name={icon} />
        <select value="" onChange={e => { const v = e.target.value; if (v) setSel([...sel, v]); }}>
          <option value="">{rest.length ? `اختر ${noun} لإضافتها…` : `${all} مختارة`}</option>
          {rest.map(p => <option key={p.id} value={p.id}>{p.name}{p.id === main ? ' (الرئيسية)' : ''}</option>)}
        </select>
      </div>
      {sel.length > 0 && (
        <div className="fb-picked">
          {sel.map(id => (
            <span key={id} className="chip fbp"><Icon name={icon} />{name(id)}{id === main ? ' (الرئيسية)' : ''}
              <button type="button" title="إزالة" onClick={() => setSel(sel.filter(x => x !== id))}>×</button></span>
          ))}
        </div>
      )}
      <div className="pg-tools">
        <button type="button" className="btn sec" onClick={() => setSel(pages.map(p => p.id))}>{all}</button>
        {main !== undefined && <button type="button" className="btn sec" onClick={() => setSel(main ? [main] : [])}>الرئيسية فقط</button>}
        {sel.length > 0 && <button type="button" className="btn sec" onClick={() => setSel([])}>إلغاء الكل</button>}
      </div>
    </div>
  );
}
