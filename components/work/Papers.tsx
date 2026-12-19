'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Icon } from '../Icon';
import { api } from './Gate';

// الطباعة: الأذونات على A4، وملصقات QR للمعدات.

// محتوى رمز QR أرقام فقط: قارئ الباركود يعمل كلوحة مفاتيح، فلو كانت اللغة عربية لانقلبت الحروف.
const PRE = '4812';
export const qrText = (id: number) => PRE + String(id).padStart(6, '0');
// الرقم العربي ٤ يُقرأ مثل 4. يرجع رقم المعدة الداخلي، أو 0 إن لم يكن رمزاً من عندنا.
export const readQr = (s: string) => { const d = s.trim().replace(/[٠-٩]/g, x => String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))); return new RegExp(`^${PRE}\\d{6}$`).test(d) ? Number(d.slice(PRE.length)) : 0; };

function Qr({ text }: { text: string }) {
  const m = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules, n = m.size;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return <svg className="qr" viewBox={`-2 -2 ${n + 4} ${n + 4}`} shapeRendering="crispEdges"><path d={d} fill="#000" /></svg>;
}

// نافذة معاينة فوق اللوحة. عند الطباعة يظهر ما بداخلها فقط.
function Sheet({ children, tools, page, onClose }: { children: ReactNode; tools?: ReactNode; page: string; onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add('printing');
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => { document.body.classList.remove('printing'); removeEventListener('keydown', key); };
  }, [onClose]);
  return createPortal(
    <div className="psheet" role="dialog" aria-label="معاينة الطباعة">
      <style>{`@page{${page}}`}</style>
      <div className="pbar"><button className="btn" onClick={() => print()}><Icon name="print" />طباعة</button>{tools}<button className="btn ghost" onClick={onClose}>إغلاق</button></div>
      {children}
    </div>, document.body);
}

const TITLE: Record<string, string> = { request: 'طلب خروج معدات', out: 'إذن خروج معدات', return: 'محضر إرجاع معدات', in: 'إذن دخول مخزن', issue: 'إذن صرف مواد' };
export const paperNo = (v: { kind: string; year: number; seq: number }) => `${v.year}/${String(v.seq).padStart(4, '0')}`;
export const paperTitle = (k: string) => TITLE[k] || k;
const SIGN: Record<string, string[]> = {
  request: ['مقدم الطلب', 'أمين المخزن', 'مدير مكتب الإعلام'], out: ['المستلم', 'أمين المخزن', 'مدير مكتب الإعلام'],
  return: ['المسلِّم', 'أمين المخزن', 'مدير مكتب الإعلام'], in: ['المسلِّم', 'أمين المخزن', 'مدير مكتب الإعلام'], issue: ['المستلم', 'أمين المخزن', 'مدير مكتب الإعلام'],
};
type Line = { code?: string; name: string; serial?: string; qty?: number; unit?: string; note?: string | null; condition?: string | null; missing?: boolean };
type V = { id: number; kind: string; year: number; seq: number; created_at: string; data: { task?: string; place?: string; from?: string; to?: string; due?: string; person?: string; source?: string; ref?: string; note?: string; by: string; lines: Line[] } };
const day = (d?: string) => d ? new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString('en-GB', { timeZone: 'Africa/Tripoli' }) : '';

export function Paper({ id, onClose }: { id: number; onClose: () => void }) {
  const [v, setV] = useState<V | null>(null), [err, setErr] = useState('');
  useEffect(() => { api(`/api/store?voucher=${id}`).then(setV, e => setErr(e.message)); }, [id]);
  if (!v) return err ? <p className="err">{err}</p> : null;
  const d = v.data, gear = v.kind !== 'issue', supplies = v.kind === 'in' || v.kind === 'issue';
  const state = (l: Line) => l.missing ? 'لم ترجع بعد' : l.condition === 'ok' ? 'سليمة' : `${l.condition === 'lost' ? 'مفقودة' : 'غير سليمة'}: ${l.note || ''}`;
  const meta: [string, string | undefined][] = [['المهمة', d.task], ['المكان', d.place], ['الفترة', d.from && (d.from === d.to ? day(d.from) : `${day(d.from)} إلى ${day(d.to)}`)], ['موعد الإرجاع', day(d.due)],
    [v.kind === 'issue' ? 'المستلم' : 'مسؤول المعدات', d.person], ['المصدر', d.source], ['رقم الفاتورة أو المراسلة', d.ref]];
  return (
    <Sheet page="size:A4;margin:14mm" onClose={onClose}>
      <article className="paper">
        <header><img src="/brand/logo.png" alt="" /><div><b>الهيئة العامة للأوقاف والشؤون الإسلامية</b><span>مكتب الإعلام</span></div>
          <dl><dt>الرقم</dt><dd dir="ltr">{paperNo(v)}</dd><dt>التاريخ</dt><dd dir="ltr">{day(v.created_at)}</dd></dl></header>
        <h1>{paperTitle(v.kind)}</h1>
        <dl className="pmeta">{meta.filter(x => x[1]).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
        <table><thead><tr><th>م</th>{gear && <th>رقم المعدة</th>}<th>{gear && !supplies ? 'المعدة' : 'البيان'}</th>{gear && <th>الرقم التسلسلي</th>}{supplies && <th>الكمية</th>}<th className="wide">{v.kind === 'return' ? 'الحالة عند الإرجاع' : 'ملاحظات'}</th></tr></thead>
          <tbody>{d.lines.map((l, i) => <tr key={i}><td>{i + 1}</td>{gear && <td dir="ltr">{l.code || '-'}</td>}<td>{l.name}</td>{gear && <td dir="ltr">{l.serial || '-'}</td>}{supplies && <td>{l.qty} {l.unit || 'قطعة'}</td>}<td>{v.kind === 'return' ? state(l) : l.note}</td></tr>)}</tbody></table>
        <p className="ptotal">عدد البنود: {d.lines.length}</p>
        {d.note && <p className="pnote">ملاحظات: {d.note}</p>}
        {(v.kind === 'out' || v.kind === 'request') && <p className="pnote">المستلم مسؤول عن المعدات المذكورة أعلاه حتى إرجاعها إلى المخزن وفحصها.</p>}
        <footer>{SIGN[v.kind].map(s => <div key={s}><b>{s}</b><span>الاسم:</span><span>التوقيع:</span><span>التاريخ:</span></div>)}</footer>
        <small className="pby">أصدرها من المنظومة: {d.by}</small>
      </article>
    </Sheet>
  );
}

export function Labels({ items, onClose }: { items: { id: number; code: string; name: string }[]; onClose: () => void }) {
  const [roll, setRoll] = useState(false);
  return (
    <Sheet page={roll ? 'size:50mm 30mm;margin:0' : 'size:A4;margin:10mm'} onClose={onClose}
      tools={<><button className={`chip ${roll ? '' : 'up'}`} onClick={() => setRoll(false)}>ورق A4</button><button className={`chip ${roll ? 'up' : ''}`} onClick={() => setRoll(true)}>طابعة ملصقات 50×30</button></>}>
      <div className={`labels ${roll ? 'roll' : ''}`}>{items.map(i => <div className="label" key={i.id}><Qr text={qrText(i.id)} /><div><b dir="ltr">{i.code}</b><span>{i.name}</span><small>مكتب الإعلام<br />الهيئة العامة للأوقاف</small></div></div>)}</div>
    </Sheet>
  );
}
